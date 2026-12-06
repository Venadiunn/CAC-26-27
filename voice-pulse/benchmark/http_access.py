"""Shared identity and redirect policy for scoped P0 public-source checks."""

from urllib.request import HTTPRedirectHandler

AGENT = "VOICEPulseNews/1.0"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None
