import logging
from typing import Optional

import httpx

from ..config import settings
from ..models import Alert

logger = logging.getLogger(__name__)


def dispatch_alert_notification(alert: Alert, sppg_name: Optional[str] = None) -> None:
    """Send non-blocking best-effort alert notification via Telegram Bot or Webhook."""
    message = (
        f"[MBG SafeTrace] {alert.severity.upper()} - {alert.kind}\n"
        f"Dapur: {sppg_name or alert.sppg_id or '-'}\n"
        f"Info: {alert.title}"
    )

    if settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_CHAT_ID:
        try:
            url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage"
            httpx.post(
                url,
                json={"chat_id": settings.TELEGRAM_CHAT_ID, "text": message},
                timeout=3.0,
            )
        except Exception as exc:
            logger.warning("Gagal mengirim notifikasi Telegram: %s", exc)

    if settings.ALERT_WEBHOOK_URL:
        try:
            httpx.post(
                settings.ALERT_WEBHOOK_URL,
                json={
                    "alert_id": alert.id,
                    "severity": alert.severity,
                    "kind": alert.kind,
                    "title": alert.title,
                    "sppg_id": alert.sppg_id,
                    "batch_id": alert.batch_id,
                    "message": message,
                },
                timeout=3.0,
            )
        except Exception as exc:
            logger.warning("Gagal mengirim webhook alert: %s", exc)
