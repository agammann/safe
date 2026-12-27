# Changes

## 1.0.9

- Compare fictional network checks with measured reports clearly labeled.

## 1.0.8

- Checks and history comparisons now treat equivalent spellings of the same IPv6 address as unchanged.

## 1.0.7

- Keep **Before** and **After** in place when saved checks change. Removing one report replaces only that choice, even if you kept the default pair or left the comparison screen.

## 1.0.6

- Keep the other report selected when another tab removes **Before** or **After**. If two or more reports remain, Safe replaces only the missing choice.
- End the previous Undo opportunity even when another tab writes unreadable history. Safe leaves that history unchanged.

## 1.0.5

- Open **Compare saved checks** from any report to compare it with a different saved check.
- Keep the comparison in sync with the selectors when a selected check is removed.
- Preserve an empty saved history value until you choose **Reset saved data** in **Privacy & data**. New checks remain available in the current session.

## 1.0.4

- Open the fictional café report directly with `#example` and see which Safe version is running. Closing the report removes the shortcut from the URL so a reload returns to the check screen.
- See what the 48 ms median means beside the example result. It measures neither WiFi speed nor signal strength.
- Correct the documented Tabler and Tabler Icons versions to match the bundled packages.

## 1.0.3

- Try a fictional café report offline without running a network check or changing saved history.
- Show the limits of browser checks and use the package version for the sidebar and exported reports.

## 1.0.2

- Align the current Tabler core and Icons attribution with the installed packages while retaining their license notices.
- Deliver the dependency and verification tooling updates already on main with matching application and export labels.
- Check exported version labels against package metadata in the existing unit and controlled browser checks.

## 1.0.1

- Provide an explicit same-origin SVG favicon so browsers receive the intended icon instead of a missing default favicon request.
- Keep the application and exported report version aligned with the immutable source package.
- Verify the built icon loads and decodes without missing same-origin assets or local console errors.

## 1.0.0

Safe records evidence from three browser HTTPS diagnostic requests, saves the latest 20 reports without public IP addresses, compares session observations and exports readable JSON reports.

Unreadable saved data stays unchanged when a new check completes. New results remain available in the session until you explicitly reset saved data in Privacy. Duplicate saved identifiers are recovered once, and persistence errors remain visible after removal, reset or undo.

This release adds the MIT application license, updates available dependency patches, and provides a versioned source ZIP with checksums. Linux and Windows checks install, build, test and run the extracted source consumer before publication. The public website has a separate deployment verification.
