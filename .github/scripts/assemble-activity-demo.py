"""Extract the demonstrated operations from the two authenticated Linux fixtures."""

import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path


def duration(path):
    return float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path),
    ], text=True))


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def scene_events(path, capture, base):
    timeline = path / f"{capture}.jsonl"
    if timeline.exists():
        return {
            event["marker"]: (event["at"] - base) / 1000
            for event in map(json.loads, timeline.read_text().splitlines())
        }
    # The observer may time out after the Electron subprocess has proven every effect.
    # Recover its scene timestamps only from a log that contains the successful proof.
    log = (path / "stop.log").read_text(encoding="utf-8-sig")
    report = re.search(r'(\{"status":"pass","selected":.*\})', log)
    proof = json.loads(report[1]) if report else {}
    if not all(proof.get(key) is True for key in (
        "queryDialogCancelNoReservation", "querySubmitted", "selectedExitedAfterConfirmation",
        "keptResponsiveAfterStop", "freshPreviewAfterExit",
    )):
        raise ValueError("No successful native Stop proof in the recovery run")
    return {
        marker: datetime.fromisoformat(instant).timestamp() - base / 1000
        for instant, marker in re.findall(r'([0-9T:.\-]+Z)[^\n]*Activity demo scene: (stop-[a-z]+)', log)
    }


def main():
    source, output = map(Path, sys.argv[1:])
    output.mkdir(parents=True, exist_ok=True)
    scenes = [
        ("stop", "stop", "Stop"),
        ("custody", "move", "Move — produtor XLSX"),
        ("custody", "attest", "Atestação"),
    ]
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary)
        clips = []
        chapters = [";FFMETADATA1", "title=Orchestra Activity Monitor no Desktop Linux"]
        elapsed = 0
        for capture, scene, title in scenes:
            path = source / capture
            recording = path / f"{capture}.mp4"
            base = int((path / f"{capture}.started").read_text())
            events = scene_events(path, capture, base)
            start = max(0, events[f"{scene}-start"] - 0.2)
            result = events[f"{scene}-result"]
            end = min(duration(recording), result + 1.7)
            if not start < result < end or end - start < 3:
                raise ValueError(f"Incomplete recording for {scene}")
            clip = work / f"{scene}.mp4"
            ffmpeg("-ss", start, "-i", recording, "-t", end - start, "-an", "-r", "15",
                   "-c:v", "libx264", "-preset", "fast", "-threads", "2", "-crf", "20", "-pix_fmt", "yuv420p", clip)
            screenshot = output / f"{scene}.png"
            ffmpeg("-ss", result + 0.35, "-i", recording, "-frames:v", "1", "-update", "1", screenshot)
            if screenshot.stat().st_size < 4_096:
                raise ValueError(f"Incomplete result frame for {scene}")
            clips.append(f"file '{clip}'")
            length = round(duration(clip) * 1000)
            chapters += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={elapsed}", f"END={elapsed + length}", f"title={title}"]
            elapsed += length

        (work / "clips.txt").write_text("\n".join(clips) + "\n")
        (work / "chapters.txt").write_text("\n".join(chapters) + "\n")
        video = output / "activity-monitor-desktop.mp4"
        ffmpeg("-f", "concat", "-safe", "0", "-i", work / "clips.txt", "-f", "ffmetadata", "-i", work / "chapters.txt",
               "-map_metadata", "1", "-map_chapters", "1", "-c", "copy", "-movflags", "+faststart", video)
        if duration(video) < 9:
            raise ValueError("Assembled video is incomplete")
        print(f"Recorded Stop, Move and attestation on Linux Desktop in {duration(video):.1f}s")

    (output / "LEIA-ME.txt").write_text(
        "Abra activity-monitor-desktop.mp4 para ver os três capítulos.\n"
        "As imagens PNG mostram o resultado de cada capítulo.\n"
        "Gravação do Electron Linux em uma fixture com dados sintéticos e confirmação automatizada.\n"
        "Os diálogos, o sidecar compilado, o supervisor Omni, o broker de custódia e as operações são reais.\n"
        "As telas identificam o recorte demonstrado pela fixture.\n"
        "Move mostra a geração e releitura do XLSX na worktree protegida.\n"
        "Atestação mostra a prévia e o recibo de um par de checkouts registrados.\n"
        f"Montagem no GitHub Actions {os.environ['GITHUB_RUN_ID']} · commit {os.environ['GITHUB_SHA']}\n"
        f"Stop gravado em {os.environ['STOP_RUN']} · Move e atestação gravados em {os.environ['CUSTODY_RUN']}\n"
    )


if __name__ == "__main__":
    main()
