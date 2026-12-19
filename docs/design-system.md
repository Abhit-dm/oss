# OSS Design System and Navigation Foundation

**Status:** The existing marketplace has a responsive visual style. This document identifies reusable patterns and specifies a future cross-portal foundation. A shared component package, authenticated portal shell and dashboard menu are not currently implemented.

## Existing UI building blocks

`src/App.tsx` and `src/index.css` contain the current customer prototype: branded header, location/search controls, category and product cards, service information cards, primary/dark/text buttons, forms, cart drawer, modal dialogs, toast notices, FAQ/empty states, footer and responsive breakpoints. These are useful source patterns, but most are page-local markup rather than reusable typed components.

Preserve the warm green/paper palette, restrained borders, rounded corners, typography hierarchy, clear prototype disclosures and mobile-first layouts while extracting components only as features are actually added.

## Component conventions to establish

| Component family | Expected behavior |
|---|---|
| Header / navigation / sidebar | Semantic landmarks, role-aware visible entries, active route, mobile collapse, keyboard navigation; visibility never replaces API authorization. |
| Buttons / forms | Native controls, labels, disabled/loading/submitting states, field-level errors and explicit destructive-action confirmation. |
| Cards / tables / filters | Consistent spacing and headings; tables have accessible labels, sort/filter state and responsive alternatives. |
| Dialogs / dropdowns | Focus management, Escape and outside-click behavior where appropriate, return focus and accessible names. |
| Notifications | Announce status to assistive technology; distinguish success, warning and error. |
| Loading / empty / error states | Preserve layout, explain next action and never present an unavailable backend result as success. |

## Visual tokens

Current global tokens in `:root` include `--ink`, `--muted`, `--green`, `--green-dark`, `--paper`, `--line` and `--serif`. Existing styles should be normalized incrementally into semantic tokens for text, surface, brand, border, spacing, radius, elevation and focus state. Avoid a wholesale stylesheet rewrite. Token changes should preserve the current marketplace and pass responsive/contrast checks.

## Navigation shell plan

The requested main portal navigation is a future shell, not a set of working features. Once roles and real routes are approved, group navigation into business areas while retaining the specified labels:

- **Overview:** Dashboard.
- **Business:** Business Management, Website Management, Integrations, Settings.
- **Commerce:** Commerce, Services, Travel.
- **Operations:** Operations, Logistics, Fleet.
- **Customer and growth:** CRM.
- **Finance:** Accounting, Expenses, Invoices, Payments, GST, Reports, Finance.

The shell must filter visible links by server-supplied grants, show the selected tenant context, support mobile navigation and hide unavailable routes until real pages exist. It must not create placeholder dashboards or pretend menu visibility enforces permission. Employees, CRM users, business owners, vendors, affiliates, customers, fleet managers and super admins receive only their approved route set.

## Responsive and accessibility baseline

- Reflow headers, navigation, cards and tables at narrow widths without horizontal page overflow.
- Support keyboard-only use, visible focus indicators, semantic heading hierarchy, form labels and dialog focus management.
- Provide text alternatives for meaningful images and mark decorative imagery appropriately.
- Respect reduced-motion preferences when introducing motion.
- Validate color contrast and touch target size when shared components are implemented.
- Add automated accessibility checks and manual keyboard/screen-reader review before marking portal UI complete.

## Implementation gate

Before creating a cross-portal component library, define route ownership, permission contracts, page layouts, content density, localization and responsive breakpoints. Reuse existing app styles and prove no marketplace behavior regresses. The current Sprint 1 workspace has no actual role dashboards, so only the architecture is documented here.

