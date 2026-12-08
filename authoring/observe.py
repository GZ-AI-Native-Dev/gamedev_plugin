"""Read the active page through CLI-Anything's DOMShell browser backend."""

import asyncio
import json
import os
import re
import sys

from cli_anything.browser.core.session import Session
from cli_anything.browser.utils import domshell_backend as backend
from cli_anything.browser.utils.security import validate_url


def main():
    # Use the plugin's pinned, locally installed DOMShell stdio proxy.
    backend.DEFAULT_SERVER_CMD = os.environ["DSH_GAME_NODE"]
    backend.SERVER_PREFIX = [os.environ["DSH_GAME_DOMSHELL_PROXY"]]
    backend._build_server_args = lambda: [
        "--port", os.environ["DOMSHELL_PORT"], "--token", os.environ["DOMSHELL_TOKEN"]
    ]
    url = sys.argv[1]
    valid, reason = validate_url(url)
    if not valid:
        raise ValueError(reason)
    backend._assert_single_line("url", url)
    session = Session()
    # Keep both browser commands in one lane and one MCP connection.
    command = f"open {backend._q(url)}\ntext"
    result = asyncio.run(backend._call_execute(command, session=session))
    if backend._is_error(result):
        raise RuntimeError(backend._extract_text(result))
    output = backend._extract_text(result)
    address = re.search(r"^\s*URL:\s*([^\r\n]+)", output, re.MULTILINE)
    title = re.search(r"^\s*Title:\s*([^\r\n]+)", output, re.MULTILINE)
    count = re.search(r"^\s*AX Nodes:\s*(\d+)", output, re.MULTILINE)
    if not (address and title and count and session.domshell_lane_id):
        raise RuntimeError(output[:1800] or "DOMShell did not return a browser page")
    _, split, visible = output.partition("$ text")
    visible = re.sub(r"\s*\[lane: [^\]]+\]\s*$", "", visible).strip() if split else ""
    if visible.startswith(("Error:", "(no text content")):
        visible = ""
    print(json.dumps({
        "driver": "CLI-Anything Browser / DOMShell",
        "opened": {"url": address.group(1).strip(), "title": title.group(1).strip(), "axNodes": int(count.group(1))},
        "lane": session.domshell_lane_id, "visibleText": visible[:12500],
    }, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=True))
        sys.exit(1)
