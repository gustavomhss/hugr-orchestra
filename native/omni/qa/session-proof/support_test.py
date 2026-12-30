"""Linux Actions controls for cgroup removal races; no product or manager activation."""

import errno
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import support


class GroupOracleTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="fabric-cgroup-oracle-")
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name) / "owned.service"
        self.events = self.directory / "cgroup.events"
        self.make_group()
        lookup = patch.object(support, "group_directory", return_value=self.directory)
        lookup.start()
        self.addCleanup(lookup.stop)

    def make_group(self, content="populated 1\nfrozen 0\n"):
        self.directory.mkdir(exist_ok=True)
        self.events.write_text(content)

    def remove_group(self):
        self.events.unlink()
        self.directory.rmdir()

    def interrupted_wait(self, point, error_number, remove=False, recreate=False):
        # Keep a real descriptor open while injecting the kernfs read/seek error.
        # Removal checks themselves use the real filesystem, never a mocked exists/stat.
        original_open = Path.open
        with self.events.open() as descriptor:
            handle = MagicMock()
            handle.__enter__.return_value = handle
            handle.__exit__.return_value = False
            handle.fileno.return_value = descriptor.fileno()
            handle.read.return_value = "populated 1\nfrozen 0\n"

            def interrupted(*_):
                if remove:
                    self.remove_group()
                if recreate:
                    self.make_group("populated 0\n")
                raise OSError(error_number, "injected cgroup.events failure")

            getattr(handle, point).side_effect = interrupted

            def opened(path, *args, **kwargs):
                mode = args[0] if args else kwargs.get("mode", "r")
                if path == self.events and mode == "r":
                    return handle
                return original_open(path, *args, **kwargs)

            with patch.object(Path, "open", opened):
                support.wait_group_empty("/owned.service")

    def test_valid_populated_values(self):
        self.assertTrue(support.group_populated("/owned.service"))
        self.events.write_text("populated 0\nfrozen 0\n")
        self.assertFalse(support.group_populated("/owned.service"))
        support.wait_group_empty("/owned.service")

    def test_live_group_cannot_pass_the_existing_deadline(self):
        with self.assertRaises(TimeoutError):
            support.wait_group_empty("/owned.service", timeout=0)

    def test_missing_events_in_present_group_is_not_empty(self):
        self.events.unlink()
        for read in (support.group_populated, support.wait_group_empty):
            with self.subTest(read=read.__name__), self.assertRaises(FileNotFoundError):
                read("/owned.service")

    def test_removed_group_before_open_is_confirmed(self):
        self.remove_group()
        self.assertFalse(support.group_populated("/owned.service"))
        support.wait_group_empty("/owned.service")

    def test_removed_group_during_seek_or_read_is_confirmed(self):
        for point in ("seek", "read"):
            for error_number in (errno.ENODEV, errno.ENOENT):
                with self.subTest(point=point, errno=error_number):
                    self.make_group()
                    self.interrupted_wait(point, error_number, remove=True)

    def test_enodev_with_present_group_is_not_empty(self):
        for point in ("seek", "read"):
            with self.subTest(point=point), self.assertRaises(OSError) as raised:
                self.interrupted_wait(point, errno.ENODEV)
            self.assertEqual(raised.exception.errno, errno.ENODEV)
            self.assertTrue(self.directory.is_dir())

    def test_recreated_group_is_not_proof_of_removal(self):
        for point in ("seek", "read"):
            with self.subTest(point=point), self.assertRaises(OSError) as raised:
                self.interrupted_wait(point, errno.ENODEV, remove=True, recreate=True)
            self.assertEqual(raised.exception.errno, errno.ENODEV)
            self.assertTrue(self.directory.is_dir())

    def test_other_io_error_is_rejected_even_after_removal(self):
        for error_number in (errno.EIO, errno.EACCES):
            with self.subTest(errno=error_number), self.assertRaises(OSError) as raised:
                self.make_group()
                self.interrupted_wait("read", error_number, remove=True)
            self.assertEqual(raised.exception.errno, error_number)

    def test_inconclusive_directory_stat_is_rejected(self):
        self.events.unlink()
        for read in (support.group_populated, support.wait_group_empty):
            with self.subTest(read=read.__name__):
                with patch.object(Path, "stat", side_effect=PermissionError(errno.EACCES, "denied")):
                    with self.assertRaises(PermissionError):
                        read("/owned.service")

    def test_group_populated_requires_directory_absence_after_enodev(self):
        error = OSError(errno.ENODEV, "injected cgroup.events failure")
        with patch.object(Path, "read_text", side_effect=error):
            with self.assertRaises(OSError) as raised:
                support.group_populated("/owned.service")
            self.assertEqual(raised.exception.errno, errno.ENODEV)
            self.remove_group()
            self.assertFalse(support.group_populated("/owned.service"))

    def test_malformed_events_are_never_empty(self):
        for text in ("", "frozen 0\n", "populated 2\n", "populated -1\n",
                     "populated 0\npopulated 1\n", "populated 0 extra\n", "populated\n"):
            with self.subTest(text=text):
                self.events.write_text(text)
                for read in (support.group_populated, support.wait_group_empty):
                    with self.subTest(read=read.__name__), self.assertRaises(AssertionError):
                        read("/owned.service")


if __name__ == "__main__":
    if sys.platform != "linux" or os.environ.get("GITHUB_ACTIONS") != "true":
        raise RuntimeError("cgroup oracle controls run only on Linux GitHub Actions")
    unittest.main(verbosity=2)
