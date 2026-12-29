#!/usr/bin/env python3
"""Читает окно оплаты Google Play и говорит «СТОП», если заказ не тестовый или карта не та.

Ничего не нажимает. Код выхода: 0 — сошлось, 1 — стоп.
"""
import argparse
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

PLAY = "com.android.vending"

# Только тексты, которые Google показывает в тестовом заказе. Другой язык — дописать, увидев текст на экране.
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
# Похоже на любой другой способ оплаты: тестовый, карта с последними цифрами, известная система, баланс.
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
    """Бросает Stop, если хоть что-то не сошлось."""
    start, end = xml.find("<hierarchy"), xml.rfind("</hierarchy>")
    if start < 0 or end < 0:
        raise Stop("дерево экрана не прочитано")
    try:
        root = ET.fromstring(xml[start:end + len("</hierarchy>")])
    except ET.ParseError as error:
        raise Stop("дерево экрана повреждено") from error

    nodes = [node for node in root.iter("node") if node.get("package") == PLAY]
    texts = {normal(node.get(name) or "") for node in nodes for name in ("text", "content-desc")} - {""}

    if not texts & TEST_NOTICES:
        raise Stop("нет известного текста о тестовом заказе")
    if not texts & TEST_CARDS[card]:
        raise Stop("нужной тестовой карты на экране нет")
    if any(OTHER_PAYMENT.search(text) for text in texts - TEST_CARDS[card] - TEST_NOTICES):
        raise Stop("виден и другой способ оплаты")
    if any(node.get("checkable") == "true" for node in nodes):
        raise Stop("открыт список с выбором")
    buttons = [n for n in nodes if normal(button) in (normal(n.get("text") or ""), normal(n.get("content-desc") or ""))]
    if not normal(button) or len(buttons) != 1:
        raise Stop(f"кнопок с этим названием: {len(buttons)}, нужна одна")
    if buttons[0].get("enabled") != "true":
        raise Stop("кнопка недоступна")


def read_screen(serial):
    target = ["-s", serial] if serial else []
    try:
        result = subprocess.run(
            ["adb", *target, "exec-out", "uiautomator", "dump", "/dev/tty"],
            capture_output=True, timeout=20, check=True,
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise Stop("adb не ответил или вернул ошибку") from error
    return result.stdout.decode("utf-8", "replace")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--card", required=True, choices=TEST_CARDS, help="какая тестовая карта должна быть выбрана")
    parser.add_argument("--button", required=True, help="точный текст кнопки оплаты")
    parser.add_argument("--serial", help="устройство, если их несколько")
    args = parser.parse_args(argv)
    try:
        check(read_screen(args.serial), args.card, args.button)
    except Stop as reason:
        print(f"СТОП: {reason}", file=sys.stderr)
        return 1
    print("Сошлось. Теперь прочитайте свежий снимок своими глазами и только потом нажимайте")
    return 0


if __name__ == "__main__":
    sys.exit(main())
