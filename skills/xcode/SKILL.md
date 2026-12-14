---
name: xcode
description: How Stellar's Xcode extension works - building, running, testing and cleaning an Xcode project or workspace (iOS, macOS, simulators and devices) in a terminal tab with the project, scheme, configuration, team and destination picked in its sidebar, archives with an upload to App Store Connect, the user's own simulators (Xcode's) each in a panel of its own with its log beside it, real devices, and tools to see and use a simulator (screenshot, UI tree, tap, swipe, type, keys, logs). Use when a message starts with /xcode or $xcode, or when asked to build, run or test an iOS or macOS app, fix Xcode build errors, start a simulator, check something on it, or work with an .xcodeproj or .xcworkspace.
---

# How Xcode works

Xcode is a Stellar extension for Xcode projects, on macOS only, set up as the Android extension. Its sidebar has a
bar at the top and two sections:

- **The bar**, as Xcode's toolbar: a scheme menu (the project, `.xcodeproj` or the `.xcworkspace` next to it, which
  wins; the scheme; the configuration; and the team, the teams signed in to Xcode's Accounts or the project's own) ›
  the destination (simulators that are on, devices, simulators and generic platforms), and under them a button for
  **Run**, Build, Test, Clean and Archive and one that opens the project in Xcode.
- **Archives**: the scheme's archives in Xcode's Organizer, each with its version, build and bundle id, Open in
  Xcode and **Upload** to App Store Connect.
- **Devices**: the user's simulators (the same as in Xcode: iPhone, iPad, Apple Watch, Apple TV) and the real devices
  Xcode reaches. Each simulator runs headless in a panel of its own, its live screen in the middle (an iPhone in its
  frame; tap, drag, type there), Home, Lock and Light/Dark under it and its log beside it. + makes a new one.

These choices are kept per project; what you leave out of a tool comes from them. Use the tools below rather than
`xcodebuild` in a shell: they run in the same terminal tabs the sidebar's buttons start, show their progress and
result in the status bar, and fire the automation trigger "Een Xcode-actie is klaar".

## The project

`xcode_projects` lists the Xcode projects and workspaces in the chat's project (a few folders deep, not in `Pods`,
`node_modules`, `build`, `DerivedData`), each with its schemes and configurations, and `chosen`: what the sidebar
picked (project, scheme, configuration, destination, team). For a workspace only the schemes of its own projects
count, so an Expo or React Native app's `ios/` workspace shows the app's scheme, not the Pods ones.

## Building and running

`xcode_run` with `action`:
- `build`, `test`, `clean`: `xcodebuild … <action>` for the scheme, configuration and destination. Output goes
  through `xcbeautify` when it is installed, else `xcodebuild -quiet` (only warnings and errors).
- `run`: build, then install and launch. On a simulator its panel opens and it starts there (not Simulator.app);
  the app installs with `simctl` and launches with its console (`print`) in the tab; on a device through `devicectl`; a Mac app runs its
  executable. It needs a concrete simulator or device, not a generic destination.
- `project`, `scheme`, `configuration` (e.g. `Debug`, `Release`) and `destination` override the sidebar.
  `destination` is a simulator's or device's id, or `generic:<platform>` (`generic:iOS`); a wrong value comes back
  with the list to choose from.
- `wait: true` waits (at most 4 minutes) and gives the result and the last 60 lines: use it for build, test and
  clean, and read the errors from those lines. Not with `run`, which keeps running with the app; then you get the
  terminal id (read on with `terminal_wait` / `terminal_read`).

A change to check: `xcode_run` with `build` and `wait: true` until it succeeds, then `run` on a simulator. In a chat
the user can also type `/xcode-build [scheme]`: it builds with the sidebar's choices and puts the result in the chat.

The agent tools don't take a team: builds for a device use the team chosen in the sidebar (or the project's own
`DEVELOPMENT_TEAM`) and `-allowProvisioningUpdates`. When signing fails, say what Xcode reports and leave the
team and signing settings to the user.

## Simulators and devices

`xcode_devices` lists the simulators that run and the real devices Xcode reaches, each with its `udid` (a device's is
the `destination` for `xcode_run`).

`xcode_simulator`: `status` gives all simulators (name, model, OS, running or not, udid); `start` starts one (`udid`;
without it the one used last) and waits until its home screen is up; `stop` stops one. Several can run at once. These
are the user's own simulators, the same as in Xcode: start the one that fits (an iPad for an iPad layout), don't make
new ones unasked; the user makes them with + in Devices. The first time, Stellar needs idb installed (a button in the
sidebar or panel, Apple silicon only); leave that to the user.

## Looking and using

Coordinates are in the pixels of `xcode_screenshot` (its long edge 1200 px), for every tool; these work on simulators
only. Every tool takes `device` (a udid); without it the running one is used.
- `xcode_screenshot`: what the screen shows.
- `xcode_ui`: the buttons, fields and texts on screen with their centre (`knop: "Inloggen" #login @ (100, 150)`).
  Faster and more exact than a screenshot to find what to tap; a game or web view has no tree, then use the screenshot.
- `xcode_tap`, `xcode_swipe` (swipe up to scroll down), `xcode_type` (into the focused field: tap it first; the
  characters of a US keyboard), `xcode_key` (`home`, `lock`, `enter`, `delete`, `tab`, arrows, …).
- `xcode_logs`: the last minutes of the simulator's log (`os_log`/`Logger`): of a process (the app's name) when given,
  else the errors of the whole simulator. `print` output is in the `run` tab instead (`terminal_read`).

A change to check on a simulator: `xcode_run` with `build` and `wait: true`, then `run`, then `xcode_ui` or
`xcode_screenshot`, tap through, and `xcode_logs` or the run tab when something fails.

## Archives and uploads

Archive (sidebar only) builds for the generic platform into Xcode's Archives folder, so it shows in the Organizer,
and opens it there. Upload exports an archive with Xcode's own account (automatic signing, symbols included, the
build number as it is) and sends it to App Store Connect. Both are the user's: they need the right signing, a new
build number and their consent. Don't archive or upload with `xcodebuild` yourself.

## Working with the user

- Say which scheme and destination you built for, and whether it succeeded.
- `xcbeautify` missing: the sidebar offers to install it (`brew install xcbeautify`); without it you see only
  warnings and errors, which is enough to fix a build.
- Schemes come from the project: a new target needs a shared scheme (`xcshareddata/xcschemes`) to show up.
