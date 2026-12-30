import os
import smtplib
import ssl
from email.message import EmailMessage


def send_email():
    required = ("SMTP_SERVER", "SMTP_USERNAME", "SMTP_PASSWORD")
    missing = [name for name in required if not os.environ.get(name)]
    if missing:
        raise RuntimeError(
            "Configure these GitHub Actions secrets before enabling email: "
            + ", ".join(missing)
        )

    server = os.environ["SMTP_SERVER"]
    port = int(os.environ.get("SMTP_PORT") or "587")
    username = os.environ["SMTP_USERNAME"]
    password = os.environ["SMTP_PASSWORD"]
    sender = os.environ.get("SMTP_FROM") or username
    status = os.environ["CI_STATUS"]

    message = EmailMessage()
    message["From"] = sender
    message["To"] = "anil@vensysco.in"
    message["Subject"] = f"Playwright CI {status.upper()} - {os.environ['CI_WORKFLOW']}"
    message.set_content(
        "\n".join(
            (
                f"Status: {status}",
                f"Workflow: {os.environ['CI_WORKFLOW']}",
                f"Event: {os.environ['CI_EVENT']}",
                f"Ref: {os.environ['CI_REF']}",
                f"Run: {os.environ['CI_RUN_URL']}",
            )
        )
    )

    if port == 465:
        with smtplib.SMTP_SSL(
            server, port, timeout=30, context=ssl.create_default_context()
        ) as connection:
            connection.login(username, password)
            connection.send_message(message)
    else:
        with smtplib.SMTP(server, port, timeout=30) as connection:
            connection.ehlo()
            connection.starttls(context=ssl.create_default_context())
            connection.ehlo()
            connection.login(username, password)
            connection.send_message(message)


if __name__ == "__main__":
    send_email()
