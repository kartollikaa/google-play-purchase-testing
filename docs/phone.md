# Drive the phone from a computer

The phone is real, the tester's account is real, and often an agent does the tapping. So read the screen first and touch it second.

## Preparation

- [ ] USB debugging is on, and `adb devices` shows **one** device. If there are several, pass `-s <serial>`, and keep the serial out of documents.
- [ ] The versions of Android, Chrome, Google Play Store and the app are written down.
- [ ] You know where the app came from: for an install from Google Play, expect `installerPackageName=com.android.vending`.

  ```sh
  adb shell getprop ro.build.version.release
  adb shell dumpsys package com.android.chrome | grep versionName
  adb shell dumpsys package com.example.app | grep -E 'versionName|installerPackageName'
  ```

- [ ] The screen stays on during the run: a locked phone stops the script in the middle of a payment. Write the old value down and put it back afterwards.

  ```sh
  adb shell settings get global stay_on_while_plugged_in
  adb shell svc power stayon usb
  adb shell settings put global stay_on_while_plugged_in OLD_VALUE
  ```

- [ ] Notifications are muted: someone else's message must not end up in a screenshot or under a tap.

## Read the screen

The accessibility tree gives you texts and coordinates. That is more reliable than recognising a button in a picture.

Keep the files out of git. This repository ignores the `private/` folder; in another project use a folder outside it, or check first that `git check-ignore private/` prints the name.

```sh
mkdir -p private
adb exec-out uiautomator dump /dev/tty > private/screen.xml
adb exec-out screencap -p > private/screen.png
```

Google documents the [`screencap`](https://developer.android.com/tools/adb#screencap) command.

- Take coordinates from a fresh tree. Read the screen again after every tap.
- The tree can be empty or stale while an animation runs. Wait and read again; do not tap blind.
- A screen may forbid screenshots. Do not work around it; ask a person to read it out.

## Check before tapping Buy

[tools/pay_guard.py](../tools/pay_guard.py) reads the tree and answers "STOP" if anything in the Google Play window is wrong:

1. the known test order text is missing;
2. the test card you need is missing, or another payment method **that the script recognises** is visible next to it: English names of test cards, last digits of a card, well-known payment systems;
3. a list of choices is open;
4. the button with the exact name is missing, disabled, or not the only one.

```sh
python3 tools/pay_guard.py --card always-approves --button '1-tap buy'
```

![The script stops on a real card and on a missing test order notice](images/pay-guard.png)

**The script does not tap.** It catches an obvious mistake, but it does not know which payment method is selected and does not recognise all of them: it will miss carrier billing or a name in another language.
The tree does not promise to show the selection, and the screen can change
right after it is read. So after the answer "Matches":

- [ ] take a fresh screenshot and read **with your own eyes** the test order text and the card name **in the row of the selected payment method**;
- [ ] tap right away, touching nothing between the screenshot and the tap. If anything changed, start the check over.

Two more conditions:

- [ ] The texts at the top of the script have been compared with your screen. They are in English; for another language add your own, once you have seen them in the window **with the card that always declines**.
  Do not add names of real cards or texts from ordinary windows.
- [ ] Before the first payment you have seen that the script can refuse: ask it about a different card.

The script has been tested on [made-up screens](../tools/test_pay_guard.py) and has not been run on a phone yet. It is the second lock; the first is License testing. While a payment is under way, nobody else touches the phone.

## What stays with a person

- The password, the fingerprint, a code from a message. The script and the agent do not enter them and do not ask for them in a chat.
- Adding, removing and choosing real payment methods. The agent does not touch them.
- The decision to go on if the window does not look as expected.

## Break the connection (case 14)

- [ ] Write down when you broke it: before tapping Buy, after it, after Google's answer.
- [ ] Kill the app: `adb shell am force-stop com.example.app`. A TWA page is shown by Chrome, so for a TWA use `adb shell am force-stop com.android.chrome`.
- [ ] Turn the network off on the phone and **turn it back on**: write down the undo step in advance.
- [ ] For "the server is down", it is easier to make the server return an error to one allow-listed account for the length of the trial.

## Screenshots and logs

The payment screen and the orders show email addresses, real cards, postal addresses and order numbers. So:

- screenshots, dumps and raw logcat stay in a private folder and are deleted after the trial;
- describe the screen in words in the log: "window: card declined, Got it button";
- if you must have a screenshot, crop the part you need instead of painting over the rest.
