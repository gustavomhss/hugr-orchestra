// CI-only process-handle probe. No user process is attached to either pseudoconsole.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

public static class ConptyHandleControl
{
    [StructLayout(LayoutKind.Sequential)]
    private struct Coord
    {
        internal short X;
        internal short Y;
    }

    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    private delegate int Create(Coord size, IntPtr input, IntPtr output, uint flags, out IntPtr console);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    private delegate int Resize(IntPtr console, Coord size);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    private delegate void Close(IntPtr console);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, IntPtr attrs, uint size);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessHandleCount(IntPtr process, out uint count);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, ExactSpelling = true)]
    private static extern IntPtr LoadLibraryExW(string path, IntPtr file, uint flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi, SetLastError = true, ExactSpelling = true)]
    private static extern IntPtr GetProcAddress(IntPtr module, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool FreeLibrary(IntPtr module);

    public sealed class Result
    {
        public int Iterations { get; set; }
        public uint StartHandles { get; set; }
        public uint EndHandles { get; set; }
        public long HandleDelta { get; set; }
        public uint SettledHandles { get; set; }
        public string ObservedHostPath { get; set; }
        public int RemainingHostProcesses { get; set; }
    }

    private static uint HandleCount()
    {
        uint count;
        if (!GetProcessHandleCount(GetCurrentProcess(), out count))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        return count;
    }

    private static T Export<T>(IntPtr library, string name) where T : Delegate
    {
        var address = GetProcAddress(library, name);
        if (address == IntPtr.Zero)
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Missing export: " + name);
        return Marshal.GetDelegateForFunctionPointer<T>(address);
    }

    private static string ImagePath(string path)
    {
        const string extended = @"\\?\";
        return Path.GetFullPath(path.StartsWith(extended, StringComparison.Ordinal) ? path.Substring(4) : path);
    }

    // Only report the expected full executable path. Other processes are never acted on.
    private static HashSet<int> Hosts(string path)
    {
        var ids = new HashSet<int>();
        foreach (var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(path)))
        {
            using (process)
            {
                try
                {
                    if (String.Equals(ImagePath(process.MainModule.FileName), path, StringComparison.OrdinalIgnoreCase))
                        ids.Add(process.Id);
                }
                catch (InvalidOperationException) { } // Process exited during enumeration.
                catch (Win32Exception) { } // No image read access to unrelated processes.
            }
        }
        return ids;
    }

    private static void Session(Create create, Resize resize, Close close, Action verifyHost)
    {
        SafeFileHandle inputRead, inputWrite;
        if (!CreatePipe(out inputRead, out inputWrite, IntPtr.Zero, 0))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        using (inputRead)
        using (inputWrite)
        {
            SafeFileHandle outputRead, outputWrite;
            if (!CreatePipe(out outputRead, out outputWrite, IntPtr.Zero, 0))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            using (outputRead)
            using (outputWrite)
            {
                IntPtr console;
                int created = create(new Coord { X = 80, Y = 24 }, inputRead.DangerousGetHandle(),
                    outputWrite.DangerousGetHandle(), 0, out console);
                if (created < 0 || console == IntPtr.Zero)
                    throw new InvalidOperationException("CreatePseudoConsole failed: 0x" + created.ToString("x8"));
                inputRead.Dispose();
                outputWrite.Dispose();
                try
                {
                    if (verifyHost != null)
                    {
                        int resized = resize(console, new Coord { X = 81, Y = 25 });
                        if (resized < 0)
                            throw new InvalidOperationException("ResizePseudoConsole failed: 0x" + resized.ToString("x8"));
                        verifyHost();
                    }
                }
                finally
                {
                    // The documented pre-26100 close sequence permits closing the output reader
                    // before ClosePseudoConsole. Both arms close all four pipe ends the same way.
                    inputWrite.Dispose();
                    outputRead.Dispose();
                    close(console);
                }
            }
        }
    }

    public static Result Run(string libraryPath, string hostPath, bool vendor)
    {
        const uint safeSearch = 0x100 | 0x800; // DLL directory and System32 only.
        const int iterations = 200;
        hostPath = ImagePath(hostPath);
        var library = LoadLibraryExW(libraryPath, IntPtr.Zero, safeSearch);
        if (library == IntPtr.Zero)
            throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            string prefix = vendor ? "Conpty" : "";
            var create = Export<Create>(library, prefix + "CreatePseudoConsole");
            var resize = Export<Resize>(library, prefix + "ResizePseudoConsole");
            var close = Export<Close>(library, prefix + "ClosePseudoConsole");
            var originalHosts = Hosts(hostPath);
            Session(create, resize, close, () =>
            {
                var current = Hosts(hostPath);
                current.ExceptWith(originalHosts);
                if (current.Count == 0)
                    throw new InvalidOperationException("Could not observe the expected server image: " + hostPath);
            });

            uint before = HandleCount();
            for (int i = 0; i < iterations; i++)
                Session(create, resize, close, null);
            uint after = HandleCount();

            // Closing the HPCON can be asynchronous. Observe server exit separately from the handle count.
            var deadline = Stopwatch.StartNew();
            int remaining;
            do
            {
                var current = Hosts(hostPath);
                current.ExceptWith(originalHosts);
                remaining = current.Count;
                if (remaining == 0) break;
                Thread.Sleep(50);
            } while (deadline.ElapsedMilliseconds < 5000);

            return new Result { Iterations = iterations, StartHandles = before, EndHandles = after,
                HandleDelta = (long)after - before, SettledHandles = HandleCount(),
                ObservedHostPath = hostPath, RemainingHostProcesses = remaining };
        }
        finally
        {
            FreeLibrary(library);
        }
    }
}
