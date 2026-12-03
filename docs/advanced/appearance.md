---
title: Appearance and Themes
description: How Phlix themes change the web portal look, and the three rules that explain almost every theme did not change report
---

# Appearance and Themes

## TL;DR

Phlix themes change how the web portal looks. Three rules explain almost every "my theme did not change" report:

1. **Enabled is not applied.** Enabling a theme plugin makes the theme *available*; it does not switch your account to it.
2. **Picking a theme in Settings → Appearance is instant.** Clicking a card in the gallery applies it immediately. There is no Save button.
3. **Your theme follows your account.** The choice is stored on the server, so it shows up on every device you sign in on.

---

## 1. Enabled vs. applied

Theme plugins (see [Install from the Catalog](../plugins/install-from-catalog.md)) register one or more themes with the server when you enable them. A newly enabled theme appears in the gallery without a server restart, but your active theme stays the same until you choose the new one yourself.

Disabling or removing a theme plugin removes its themes from the gallery. If your account was using a removed theme, pick another one.

## 2. Applying a theme

1. Open **Settings → Appearance**.
2. Click the card for the theme you want.

The new look applies the moment you click. There is no Save or Apply button to press, and nothing to confirm. To switch back, click another card.

::: tip
If a card click appears to do nothing, check that the theme is enabled in the plugin list, then reload the page.
:::

## 3. Header toggle and command palette (built-in themes only)

The web portal offers two shortcuts for switching themes, and **both know only the three built-in themes** — Nocturne, Daylight, and Midnight:

- **The header theme toggle** (the icon in the top bar) cycles Nocturne → Daylight → Midnight.
- **The command palette** (`⌘K` on Mac, `Ctrl+K` elsewhere) registers exactly three theme commands — one per built-in theme.

### What happens under a plugin theme

A theme registered by a theme plugin (anything from [Install from the Catalog](../plugins/install-from-catalog.md)) is not in either list. This is deliberate: a one-tap shortcut must never silently clobber a theme you chose on purpose. So while a plugin theme is active:

- **The header toggle stops cycling.** The control never disappears: the icon stays visible so you can always tell which theme is active, and on apps with a Settings page it turns into a direct link to it. Where there is no Settings route, it shows dimmed and does nothing.
- **The palette's theme commands still work** — but running one *replaces* your plugin theme with that built-in. Re-pick the plugin theme in the gallery to undo it.

Neither shortcut can *select* a plugin theme. To apply one (or return to it), use **Settings → Appearance** and click its card, as described in section 2.

## 4. Themes follow your account

The selected theme is saved to your user settings on the server, not in the browser. That means:

- Signing in on another browser, phone, or TV client shows the same theme.
- Clearing browser data does not reset your theme.
- If you change the theme on two devices, the **last change wins** on every device.

Each user on a server picks their own theme; your choice does not affect other accounts.

## See Also

- [Theme plugins (developer reference)](../developers/ui-themes.md) — how themes are packaged and registered.
- [Install from the Catalog](../plugins/install-from-catalog.md)
