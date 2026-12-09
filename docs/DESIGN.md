---
name: ServicePulse
description: Operations console for NServiceBus systems. Problems first, calm otherwise.
colors:
  brand: "#00a3c4"
  canvas: "#f2f6f7"
  surface: "#ffffff"
  danger: "#ce4844"
  trial: "#b22222"
  healthy: "#00c468"
  success: "#198754"
  info: "#1b809e"
  warning: "#b45309"
  chrome: "#1a1a1a"
  chrome-ink: "#b5b5b5"
  chrome-ink-active: "#ffffff"
  chrome-hover: "#2b2b2b"
  chrome-divider: "#333333"
  chrome-strip: "#0d0d0d"
  chrome-strip-ink: "#a6a6a6"
typography:
  body:
    fontFamily: "Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
  page-title:
    fontFamily: "Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "30px"
    fontWeight: 700
  version-strip:
    fontFamily: "Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 400
rounded:
  sm: "4px"
spacing:
  side-bar: "224px"
  side-bar-collapsed: "64px"
components:
  side-bar:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.chrome-ink}"
    width: "{spacing.side-bar}"
  side-bar-item:
    textColor: "{colors.chrome-ink}"
    typography: "{typography.body}"
    padding: "8px 20px"
    height: "40px"
  side-bar-item-hover:
    backgroundColor: "{colors.chrome-hover}"
    textColor: "{colors.chrome-ink-active}"
  side-bar-item-active:
    backgroundColor: "{colors.chrome-hover}"
    textColor: "{colors.chrome-ink-active}"
  count-badge:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
  version-strip:
    backgroundColor: "{colors.chrome-strip}"
    textColor: "{colors.chrome-strip-ink}"
    typography: "{typography.version-strip}"
    height: "28px"
  trial-license-bar:
    backgroundColor: "{colors.trial}"
    textColor: "{colors.surface}"
    padding: "6px 16px"
  toast:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    width: "400px"
    padding: "14px"
---

# Design System: ServicePulse

This document describes the visual rules of ServicePulse. The values above are mirrored as `--sp-*` CSS custom properties on `:root` in `src/Frontend/src/assets/main.css`, for example `colors.chrome` as `--sp-chrome` and `colors.brand` as `--sp-blue`. Change a value in both places in the same pull request. [Navigation shell](frontend/navigation-shell.md) describes how the shell behaves at each width.

## Overview

ServicePulse is an operations console. People open it mostly when something is wrong in production, or while developing to understand how their system behaves ([product](PRODUCT.md)). The design follows from that:

- Problems first. What is broken and needs action is visible before anything else: counts and warnings sit next to the area they belong to, in the navigation itself.
- Calm when healthy. A healthy system shows no decoration: no "all good" banners, no colour without meaning.
- The existing look is kept. Dark application chrome, a light canvas for content, the teal brand mark. Changes improve structure, legibility, and accessibility rather than restyle.

**Key characteristics:**

- A dark left side bar holds all navigation; content sits on a light canvas.
- Colour carries state (danger, warning, trial, healthy) or the current location, never decoration.
- One typeface family, sized for dense, scannable lists.

## Colors

A restrained palette: neutral chrome and canvas, the brand teal, and state colours.

### Primary

- **Brand teal**: the ServicePulse mark, the bar that marks the current area in the side bar, and the "Updates available" icon in the version strip.

### Neutral

- **Chrome**: side bar background. **Chrome ink** is item text on it (8.5:1).
- **Chrome hover**: background for hovered items and the current area, with **chrome ink active** text (14.2:1).
- **Chrome divider**: separates the bottom section of the side bar.
- **Chrome strip** and **chrome strip ink**: the version strip at the bottom of the side bar (8.0:1).
- **Canvas**: page background behind content. **Surface**: panels and lists.

### State

- **Danger**: count badges for things that need action, such as failed messages, failing custom checks, and unhealthy heartbeats (white text at 4.5:1).
- **Trial**: the trial license bar (white text at 6.7:1).
- **Healthy**: the "platform up to date" icon in the version strip (8.4:1).
- **Success**, **info**, **warning**, and **danger** on white: the accent bar, icon, and primary action of toasts (4.5:1 or more).

**The Meaning Rule.** A colour other than the neutrals always means a state or the current location. Status is never shown by colour alone: a count, a word, or an icon carries it too.

**The Contrast Rule.** Text meets WCAG 2.2 AA: 4.5:1 for normal text, 3:1 for large text and for icons that carry meaning.

## Typography

**Body font:** Helvetica Neue (with Helvetica, Arial, sans-serif).

**Character:** neutral and compact; the content (endpoint names, exception types, counts) is the voice.

- **Body:** 14px, line height 1.43. Side bar items use it too.
- **Page title:** 30px bold.
- **Version strip:** 11px.

## Layout

Desktop is the main target ([product](PRODUCT.md)), and desktop screens are wider than they are tall, so horizontal space is cheap and vertical space is scarce.

**The Vertical Space Rule.** Vertical space belongs to content. Persistent shell elements sit at the side: navigation is a left side bar, there is no top navigation bar, and a footer appears only when there is license information to show, under the content column and never under the side bar.

- **Side bar:** 224px wide, collapsible to a 64px icon rail. Between 768px and 1279px it is always a rail and expands over the content instead of pushing it. Below 768px it is a drawer that a menu button opens.
- **Content:** fills the remaining width and scrolls on its own; the side bar stays in place. Views keep a 930px minimum width and scroll horizontally below it.
- **View margins:** most views wrap their content in a container 92% of the content width, centred.

## Elevation & Depth

Flat. Regions are separated by colour (dark chrome against a light canvas) and by 1px dividers. Two things float above the page and carry a shadow: the side bar while it overlays content on medium screens (`box-shadow: 4px 0 16px rgb(0 0 0 / 30%)`), and toasts (`0 1px 3px rgb(0 0 0 / 8%), 0 8px 24px rgb(0 0 0 / 12%)`).

## Motion

Only the side bar and toasts move in the shell. When it resizes between the rail and full width, each part that changes place, such as the logo, the collapse button, the items, and the count badges, travels to its new position. On phones the side bar slides in as a drawer. Both take 300ms on a standard ease-in-out curve, set by `--sp-motion-duration` and `--sp-motion-ease` in `main.css`, and new shell animations use the same two tokens. Toasts slide in from the right and out to the right, and the others in the stack move to their new place, using the same two tokens. When the user prefers reduced motion, the side bar and toasts change at once.

## Shapes

Square side bar items. Small 4px rounding on icon buttons in the side bar, such as the collapse button and the update status icon. Count badges are pills.

## Components

### Side bar

The single place for navigation. From top to bottom:

1. The ServicePulse logo, linking to the dashboard, and the collapse button.
2. The areas: Dashboard, Heartbeats, Monitoring, All Messages, Failed Messages, Custom Checks, Events, Platform health, Usage, and Configuration.
3. A bottom section, separated by a divider: the signed-in user when authentication is enabled, Feedback, and the version strip.

Areas the user may not use, or capabilities that are not configured, are not shown.

### Side bar item

Icon (16px) and label in one row, at least 40px high. States: default (chrome ink), hover (chrome hover background, white text), current area (chrome hover background, white text, and a 4px brand teal bar on the left edge), keyboard focus (2px white outline). Labels are always present for assistive technology; in the rail they are visually hidden, not removed, and show as a tooltip on hover and keyboard focus.

### Count badge and warning mark

A danger pill with a number sits at the end of an item when that area has something needing action. A warning triangle marks degraded or misconfigured areas, such as Platform health, Configuration, and Usage. In the rail both move to the icon's top right corner.

### Version strip

One line at the very bottom of the side bar: the ServicePulse version, the hosting mode (Integrated or Standalone), and an update status icon. The icon is brand teal and links to Platform health when any platform component has an update, and healthy green otherwise; a tooltip and hidden text name the status. In the rail only the icon shows.

### Footer

Carries license information only: for a valid trial license, a trial bar reading "<license type> license, non-production use only" that links to the license page. With any other license there is no footer.

### Toast

A short message about something that just happened, such as a saved change or a failed request. Toasts stack in the bottom right corner, newest at the bottom, 400px wide; below 600px they span the full width at the bottom. A toast is a white surface with body text, a 4px bar on its left edge and an icon in its state colour (success, info, warning, danger), the type name as hidden text, an optional bold title, the message, and a close button. Actions in a toast, such as "View connection settings", are small outline buttons, and a primary action, such as "Extend your license", is filled with the state colour. A link inside a sentence stays an underlined link. The toasts sit in a region named "Notifications", and each toast is an alert for assistive technology. A new toast never takes focus.

The toast stack is a manual popover, so it renders in the top layer above the rest of the page. A modal dialog makes everything outside it inert, popovers included, so while a modal dialog is open the stack moves into the dialog and shows again above it. Inside a dialog whose content is marked `aria-modal`, it goes into that element, so screen readers still reach it. Code that opens a modal dialog calls `useModalDialog`, which tells the toasts where to go. When dialogs are stacked, the toasts follow the one opened last.

Success and info toasts close after 5 seconds, warning and error toasts after 10 seconds. A toast that needs action, such as an expiring license or a downloaded report to send on, stays until the user closes it. The time stops while the pointer is over a toast, while keyboard focus is in it, and while the browser window is in the background, including when the page loads in a background tab. Focus from a mouse click does not stop it, so a toast still closes after its link is clicked. Clicking a toast does nothing except on its links and close button.

A message is text. A toast that needs a link or a button, such as "View connection settings", is built from markup, never from an HTML string. That markup renders inside the toast container, so it can use what the app provides, such as the router, but not what a view provides to its own children.

## Do's and Don'ts

### Do:

- **Do** put a count or warning next to the navigation item it belongs to.
- **Do** keep a text label on every navigation item, also for screen readers when it is visually hidden.
- **Do** use the `--sp-*` tokens in `main.css` for colours, sizes, rounding, and motion in new shell styles.
- **Do** name components by role, such as "side bar item" or "count badge", not by a library's class names.
- **Do** build views from the shared components in `src/Frontend/src/components`, as the [UI guideline](guidelines/ui.md) requires.

### Don't:

- **Don't** add a top navigation bar or a permanent footer; they take vertical space from content.
- **Don't** use brand teal for text on the canvas or on white: it reaches only 2.7:1 and 3.0:1 there.
- **Don't** show healthy status as decoration.

### Known gaps

- **Brand teal on light backgrounds.** Links, tabs, and primary buttons inside pages use brand teal on white or canvas, which fails AA for text. It needs a darker interactive teal.
- **Page content on small screens.** Views keep a 930px minimum width, so phones and narrow tablets scroll horizontally. `docs/PRODUCT.md` requires every task to be usable there.
- **Bootstrap theming.** Count badges, the user menu, and page-level buttons and tabs still get part of their look from Bootstrap classes, which the tokens do not reach. The user menu also relies on Bootstrap's dropdown behavior until Bootstrap is removed.
