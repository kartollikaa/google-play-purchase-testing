"""python3 -m unittest discover -s tools"""
import contextlib
import io
import unittest
from unittest import mock

import pay_guard

NOTICE = "This is a test order, you will not be charged."
CARD = "Test card, always approves"
BUTTON = "1-tap buy"


def node(text, package=pay_guard.PLAY, **attributes):
    attributes = {"enabled": "true", "checkable": "false", **attributes}
    extra = " ".join(f'{name}="{value}"' for name, value in attributes.items())
    return f'<node text="{text}" content-desc="" package="{package}" {extra} />'


def screen(*nodes):
    return "<?xml version='1.0'?><hierarchy>" + "".join(nodes) + "</hierarchy>\nUI hierchary dumped to: /dev/tty"


GOOD = screen(node(NOTICE), node(CARD), node(BUTTON))


class CheckTest(unittest.TestCase):
    def stopped(self, xml, card="always-approves", button=BUTTON):
        with self.assertRaises(pay_guard.Stop):
            pay_guard.check(xml, card, button)

    def test_test_order_with_the_expected_card_passes(self):
        pay_guard.check(GOOD, "always-approves", BUTTON)

    def test_order_without_the_test_notice_stops(self):
        self.stopped(screen(node("Example app"), node(CARD), node(BUTTON)))
        self.stopped(screen(node("Not true: " + NOTICE), node(CARD), node(BUTTON)))

    def test_real_or_wrong_card_stops(self):
        self.stopped(screen(node(NOTICE), node("Visa-0000"), node(BUTTON)))
        self.stopped(GOOD, card="always-declines")
        self.stopped(screen(node(NOTICE), node(BUTTON)))

    def test_any_other_payment_beside_the_test_card_stops(self):
        for other in ("Visa-0000", "•••• 0000", "PayPal", "Google Play balance", "Slow test card, declines after a few minutes"):
            with self.subTest(other):
                self.stopped(screen(node(NOTICE), node(CARD), node(other), node(BUTTON)))

    def test_open_list_of_choices_stops(self):
        self.stopped(screen(node(NOTICE), node(CARD, checkable="true"), node(BUTTON)))

    def test_texts_of_another_app_do_not_count(self):
        self.stopped(screen(node(NOTICE, package="com.example.app"), node(CARD), node(BUTTON)))

    def test_doubtful_button_stops(self):
        for buttons in ([], [node(BUTTON)] * 2, [node(BUTTON, enabled="false")]):
            self.stopped(screen(node(NOTICE), node(CARD), *buttons))
        self.stopped(GOOD, button=" ")

    def test_unreadable_screen_stops(self):
        self.stopped("ERROR: could not get idle state.")
        self.stopped("<hierarchy><node></hierarchy>")


class CommandTest(unittest.TestCase):
    def test_only_reads_the_screen_and_reports_by_exit_code(self):
        for xml, code in ((GOOD, 0), (screen(node(BUTTON)), 1)):
            run = mock.Mock(return_value=mock.Mock(stdout=xml.encode()))
            with mock.patch.object(pay_guard.subprocess, "run", run), contextlib.redirect_stdout(io.StringIO()), \
                    contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(pay_guard.main(["--card", "always-approves", "--button", BUTTON]), code)
            self.assertEqual([call.args[0] for call in run.call_args_list],
                             [["adb", "exec-out", "uiautomator", "dump", "/dev/tty"]])


if __name__ == "__main__":
    unittest.main()
