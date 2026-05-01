import logging
from pathlib import Path

from config import settings

logger = logging.getLogger(__name__)

_api = None
_COOKIES_FILE = Path(settings.data_dir) / "twitter_cookies.txt"


class TwitterAuthError(Exception):
    pass


def _load_cookie_str() -> str:
    """Return twitter_cookies from settings, or fall back to the file saved by the webapp."""
    val = (settings.twitter_cookies or "").strip()
    if not val and _COOKIES_FILE.exists():
        val = _COOKIES_FILE.read_text(encoding="utf-8").strip()
        if val:
            logger.info("Twitter: loaded cookies from %s", _COOKIES_FILE)
    return val


async def get_client():
    global _api
    if _api is not None:
        return _api

    try:
        import twscrape
    except ImportError:
        raise TwitterAuthError("twscrape is not installed.")

    api = twscrape.API()
    cookie_str = _load_cookie_str()

    if cookie_str:
        try:
            await api.pool.add_account(
                username="cookie_user",
                password="cookie_pass",
                email="cookie_user",
                email_password="cookie_pass",
                cookies=cookie_str,
            )
            logger.info("Twitter: authenticated via cookies")
        except Exception as exc:
            raise TwitterAuthError(f"Twitter cookie auth failed: {exc}")

    elif settings.twitter_username and settings.twitter_password:
        try:
            await api.pool.add_account(
                settings.twitter_username,
                settings.twitter_password,
                settings.twitter_username,
                settings.twitter_password,
            )
            await api.pool.login_all()
            logger.info("Twitter: logged in as %s", settings.twitter_username)
        except Exception as exc:
            raise TwitterAuthError(f"Twitter login failed: {exc}")

    else:
        raise TwitterAuthError(
            "No Twitter credentials configured. "
            "Add TWITTER_COOKIES (preferred) or TWITTER_USERNAME + TWITTER_PASSWORD to .env. "
            "Get cookies from browser DevTools → Application → Cookies → twitter.com."
        )

    _api = api
    return _api
