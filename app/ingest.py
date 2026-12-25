"""Getting a video in: checking a link, downloading it, or accepting an upload."""
from __future__ import annotations

import shutil
from pathlib import Path
from typing import Callable

from . import config


def _ydl(extra: dict):
    try:
        import yt_dlp
    except Exception as error:
        raise RuntimeError("Link import needs yt-dlp. Run: .venv/bin/pip install yt-dlp") from error
    options = {"quiet": True, "no_warnings": True, "noplaylist": True}
    # YouTube needs a JavaScript engine to read its pages. Use whichever ones this laptop has.
    engines = {name: {} for name in ("deno", "node", "bun") if shutil.which(name)}
    if engines:
        options["js_runtimes"] = engines
    options.update(extra)
    return yt_dlp.YoutubeDL(options)


def check(url: str) -> dict:
    """Reads a link without downloading: title, channel, length. Says why when it can't be imported."""
    try:
        with _ydl({"skip_download": True}) as ydl:
            info = ydl.extract_info(url, download=False)
    except RuntimeError as error:
        return {"ok": False, "reason": str(error)}
    except Exception as error:
        text = str(error)
        reason = "This link could not be read."
        lowered = text.lower()
        if "unable to connect" in lowered or "timed out" in lowered or "network is unreachable" in lowered:
            reason = "Couldn't reach the site. Check your internet connection and try again."
        elif "private" in lowered:
            reason = "This video is private."
        elif "members" in lowered:
            reason = "This video is for channel members only."
        elif "sign in" in lowered or "bot" in lowered:
            reason = "The site asked for a sign-in. Download the video yourself and upload the file."
        elif "unsupported url" in lowered:
            reason = "This site is not supported. Upload the file instead."
        return {"ok": False, "reason": reason, "detail": text[:300]}
    if info.get("_type") == "playlist":
        return {"ok": False, "reason": "That is a playlist or channel. Paste the link of one video."}
    if info.get("is_live"):
        return {"ok": False, "reason": "Live streams can't be clipped until they end."}
    duration = float(info.get("duration") or 0)
    if duration and duration > config.MAX_SOURCE_MINUTES * 60:
        return {"ok": False, "reason": f"This video is longer than {config.MAX_SOURCE_MINUTES} minutes."}
    return {
        "ok": True,
        "title": info.get("title") or "Untitled video",
        "channel": info.get("channel") or info.get("uploader") or "",
        "duration": duration,
        "thumbnail": info.get("thumbnail") or "",
        "site": info.get("extractor_key") or "",
        "license": info.get("license") or "",
        "url": info.get("webpage_url") or url,
        "heat": [round(float(p.get("value") or 0), 3) for p in info.get("heatmap") or []],
        "moments": most_replayed(info.get("heatmap") or [], duration),
    }


def most_replayed(heatmap: list, duration: float, count: int = 6, length: float = 35.0, lead: float = 3.0) -> list:
    """Turns YouTube's "most replayed" graph into the best moments, strongest first.

    The graph is about 100 equal slices of the video, each with a value from 0 to 1. The first slices are
    always high because everyone starts there, so they only count when the video climbs again.
    """
    points = [(float(p["start_time"]), float(p["end_time"]), float(p.get("value") or 0)) for p in heatmap if "start_time" in p]
    if len(points) < 5 or not duration:
        return []
    length = min(length, duration)
    skip = 0
    while skip < len(points) // 5 and points[skip + 1][2] <= points[skip][2]:
        skip += 1  # still sliding down from the opening rush
    found = []
    for i in sorted(range(skip, len(points)), key=lambda i: -points[i][2]):
        start, end, value = points[i]
        if len(found) >= 3 and value < found[0]["score"] / 100 * 0.4:
            break  # the rest of the video is flat
        # People jump back to just before the good part, so begin a little early and let it play out.
        a = max(0.0, min((start + end) / 2 - length * 0.3 - lead, duration - length))
        b = a + length
        if any(a < m["end"] and b > m["start"] for m in found):
            continue
        found.append({"start": round(a, 1), "end": round(b, 1), "peak": round((start + end) / 2, 1), "score": round(value * 100)})
        if len(found) == count:
            break
    return found


def download_part(url: str, start: float, end: float, out_dir: Path) -> Path:
    """Downloads only the seconds that are needed, cut exactly."""
    from yt_dlp.utils import download_range_func

    options = {
        "format": "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
        "merge_output_format": "mp4",
        "outtmpl": str(out_dir / "part.%(ext)s"),
        "download_ranges": download_range_func(None, [(start, end)]),
        "force_keyframes_at_cuts": True,
    }
    with _ydl(options) as ydl:
        ydl.extract_info(url, download=True)
    files = [f for f in sorted(out_dir.glob("part.*")) if f.suffix not in (".part", ".ytdl")]
    if not files:
        raise RuntimeError("The download finished but no video file was saved.")
    return files[0]


def download(url: str, out_dir: Path, progress: Callable[[float], None]) -> tuple[Path, str]:
    def hook(d):
        if d.get("status") == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            if total:
                progress(d.get("downloaded_bytes", 0) / total)

    options = {
        "format": "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
        "merge_output_format": "mp4",
        "outtmpl": str(out_dir / "source.%(ext)s"),
        "progress_hooks": [hook],
    }
    with _ydl(options) as ydl:
        info = ydl.extract_info(url, download=True)
    files = [f for f in sorted(out_dir.glob("source.*")) if f.suffix not in (".part", ".ytdl")]
    if not files:
        raise RuntimeError("The download finished but no video file was saved.")
    return files[0], (info.get("title") or "")[:120]
