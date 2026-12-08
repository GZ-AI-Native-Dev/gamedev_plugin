"""Exceptions raised by the Python helpers."""


class BrowserLaunchError(RuntimeError):
    """A browser launch failure with its structured capability result."""

    def __init__(self, result):
        super().__init__(result["message"])
        self.__dict__.update(result)
