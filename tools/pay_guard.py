#!/usr/bin/env python3
"""Reads the Google Play payment window and says "STOP" if it is not a test order or the card is wrong.

Taps nothing. Exit code: 0 means it matches, 1 means stop.
"""
import argparse
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

PLAY = "com.android.vending"

# Only texts that Google shows in a test order. For another language, add yours after seeing it on the screen.
TEST_NOTICES = {
    "This is a test order, you will not be charged",
}
TEST_CARDS = {
    "always-approves": {"Test card, always approves", "Test instrument, always approves"},
    "always-declines": {"Test card, always declines", "Test instrument, always declines"},
    "slow-approves": {"Slow test card, approves after a few minutes"},
    "slow-declines": {"Slow test card, declines after a few minutes"},
    "charges-back": {"Test card, approves then charges back"},
}
# Looks like some other payment method: a test one, a card with its last digits, a well-known system, a balance.
OTHER_PAYMENT = re.compile(
    r"\btest (card|instrument)\b|[•·*.…]{1,4}\s*\d{4}\b|-\d{4}\b"
    r"|\b(visa|master ?card|maestro|amex|american express|discover|jcb|unionpay|paypal|google play balance)\b",
    re.IGNORECASE,
)


class Stop(Exception):
    pass


def normal(text):
    return " ".join(text.split()).rstrip(".")


def check(xml, card, button):
    """Raises Stop if anything does not match."""
    start, end = xml.find("<hierarchy"), xml.rfind("</hierarchy>")
    if start < 0 or end < 0:
        raise Stop("the screen tree could not be read")
    try:
        root = ET.fromstring(xml[start:end + len("</hierarchy>")])
    except ET.ParseError as error:
        raise Stop("the screen tree is damaged") from error

    nodes = [node for node in root.iter("node") if node.get("package") == PLAY]
    texts = {normal(node.get(name) or "") for node in nodes for name in ("text", "content-desc")} - {""}

    if not texts & TEST_NOTICES:
        raise Stop("the known test order text is missing")
    if not texts & TEST_CARDS[card]:
        raise Stop("the expected test card is not on the screen")
    if any(OTHER_PAYMENT.search(text) for text in texts - TEST_CARDS[card] - TEST_NOTICES):
        raise Stop("another payment method is visible too")
    if any(node.get("checkable") == "true" for node in nodes):
        raise Stop("a list of choices is open")
    buttons = [n for n in nodes if normal(button) in (normal(n.get("text") or ""), normal(n.get("content-desc") or ""))]
    if not normal(button) or len(buttons) != 1:
        raise Stop(f"buttons with this name: {len(buttons)}, expected one")
    if buttons[0].get("enabled") != "true":
        raise Stop("the button is disabled")


def read_screen(serial):
    target = ["-s", serial] if serial else []
    try:
        result = subprocess.run(
            ["adb", *target, "exec-out", "uiautomator", "dump", "/dev/tty"],
            capture_output=True, timeout=20, check=True,
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise Stop("adb did not answer or returned an error") from error
    return result.stdout.decode("utf-8", "replace")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--card", required=True, choices=TEST_CARDS, help="the test card that must be selected")
    parser.add_argument("--button", required=True, help="the exact text of the payment button")
    parser.add_argument("--serial", help="the device, if there are several")
    args = parser.parse_args(argv)
    try:
        check(read_screen(args.serial), args.card, args.button)
    except Stop as reason:
        print(f"STOP: {reason}", file=sys.stderr)
        return 1
    print("Matches. Now read a fresh screenshot with your own eyes, and only then tap")
    return 0


if __name__ == "__main__":
    sys.exit(main())
