# Runs OpenCode's terminal without a window: in a pseudo-terminal, keeping what it draws in a pyte
# screen. terminal.mjs starts it with a lab computer's environment and talks to it in JSON lines, one
# request and one answer each. Shortened from OpenCode Headway's dev/tui/driver.py (MIT, same author).
#
#   {"id": 1, "cmd": "start", "argv": [...], "cwd": "...", "cols": 120, "rows": 40}
#   {"id": 1, "ok": true, ...}   or   {"id": 1, "ok": false, "error": "..."}
#
# Commands: start, stop, write, screen. The output is read all the time, so the terminal never blocks.
# Run it with -I (isolated).
import fcntl, json, os, pty, select, signal, struct, sys, termios, time

import pyte


class Terminal:
    def __init__(self, argv, cwd, cols, rows):
        self.screen = pyte.Screen(cols, rows)
        self.stream = pyte.ByteStream(self.screen)
        self.exit = None
        env = {**os.environ, "TERM": "xterm-256color", "COLORTERM": "truecolor"}
        self.pid, self.fd = pty.fork()
        if self.pid == 0:  # the child: the terminal itself
            try:
                os.chdir(cwd)
                os.execve(argv[0], argv, env)
            finally:
                os._exit(127)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        # pyte answers the questions about the terminal through this.
        self.screen.write_process_input = self.write

    def write(self, data):
        try:
            os.write(self.fd, data.encode())
        except OSError:
            pass

    def read(self):
        """Reads what is there now. False once the terminal has gone."""
        try:
            chunk = os.read(self.fd, 65536)
        except OSError:
            chunk = b""
        if not chunk:
            return False
        # The default colours, when it asks for them.
        for code, colour in ((b"10", "dddd/dddd/dddd"), (b"11", "1e1e/1e1e/1e1e")):
            if b"\x1b]" + code + b";?" in chunk:
                self.write(f"\x1b]{code.decode()};rgb:{colour}\x1b\\")
        try:
            self.stream.feed(chunk)
        except Exception as error:  # pyte may not know a sequence; the screen stays as it was
            print(f"pyte: {error}", file=sys.stderr)
        return True

    def alive(self):
        if self.exit is None:
            pid, status = os.waitpid(self.pid, os.WNOHANG)
            if pid:
                self.exit = os.waitstatus_to_exitcode(status)
        return self.exit is None

    def pump(self, seconds):
        """Keeps reading for `seconds`, or until the terminal goes away."""
        end = time.time() + seconds
        while time.time() < end and self.alive():
            if select.select([self.fd], [], [], 0.05)[0] and not self.read():
                time.sleep(0.05)

    def stop(self):
        """Ctrl+C twice, that is how a person leaves; then SIGTERM and SIGKILL. Says which one it took."""
        for key, wait in (("\x03", 0.4), ("\x03", 3.0)):
            if self.alive():
                self.write(key)
                self.pump(wait)
        how = "keys"
        for name in ("SIGTERM", "SIGKILL"):
            if self.alive():
                how = name
                os.kill(self.pid, getattr(signal, name))
                self.pump(3.0)
        os.close(self.fd)
        return {"exit": self.exit, "how": how}


def handle(term, request):
    cmd = request["cmd"]
    if cmd == "start":
        if term is not None:
            raise RuntimeError("a terminal is already running")
        term = Terminal(request["argv"], request["cwd"], request["cols"], request["rows"])
        return term, {"pid": term.pid}
    if term is None:
        raise RuntimeError("no terminal")
    if cmd == "stop":
        return None, term.stop()
    if cmd == "write":
        term.write(request["data"])
        return term, {}
    if cmd == "screen":
        return term, {"lines": [line.rstrip() for line in term.screen.display], "alive": term.alive()}
    raise RuntimeError(f"unknown command {cmd!r}")


def main():
    term = None
    stdin = sys.stdin.fileno()
    buffer = b""
    while True:
        ready = select.select([stdin] + ([term.fd] if term is not None and term.alive() else []), [], [], 0.1)[0]
        if term is not None and term.fd in ready:
            term.read()
        if stdin not in ready:
            continue
        chunk = os.read(stdin, 65536)
        if not chunk:
            break
        buffer += chunk
        while b"\n" in buffer:
            line, buffer = buffer.split(b"\n", 1)
            request = json.loads(line)
            try:
                term, answer = handle(term, request)
                reply = {"id": request["id"], "ok": True, **answer}
            except Exception as error:
                reply = {"id": request["id"], "ok": False, "error": f"{type(error).__name__}: {error}"}
            print(json.dumps(reply), flush=True)
    if term is not None:
        term.stop()


if __name__ == "__main__":
    main()
