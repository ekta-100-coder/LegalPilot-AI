import asyncio
import smtplib
from email.message import EmailMessage
from urllib.parse import quote

from app.config import Settings


class EmailDeliveryError(Exception):
    pass


def _send_message(settings: Settings, recipient: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = settings.smtp_from_email
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryError("Email delivery failed") from error


async def send_action_email(settings: Settings, recipient: str, action: str, token: str) -> None:
    if not settings.email_delivery_configured:
        raise EmailDeliveryError("Email delivery is not configured")
    action_labels = {
        "verify_email": ("Verify your LegalPilot email", "verify-email"),
        "password_reset": ("Reset your LegalPilot password", "reset-password"),
    }
    subject, route = action_labels[action]
    link = f"{settings.frontend_url.rstrip('/')}/{route}?token={quote(token)}"
    if action == "verify_email":
        body = f"Confirm your LegalPilot email address by opening this link:\n\n{link}\n\nThis link expires in {settings.email_verification_token_hours} hours."
    else:
        body = f"Reset your LegalPilot password by opening this link:\n\n{link}\n\nThis link expires in {settings.password_reset_token_minutes} minutes. If you did not request this, you can ignore this message."
    await asyncio.to_thread(_send_message, settings, recipient, subject, body)
