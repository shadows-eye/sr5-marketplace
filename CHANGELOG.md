# Changelog

All notable changes to the **SR5 Marketplace** module will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [14.007.0] - 2026-12-11

A stability update ensuring seamless compendium compatibility and reliable catalog loading across all your Shadowrun 5e modules! ✨

### 🎲 What's New & Fixed
- **Reliable Compendium Compatibility**: Fixed an issue that could prevent the Marketplace from opening or loading items when used alongside companion modules that sync or migrate compendium packs.
- **Weapon Modification Browsing**: Migrated weapon modifications now load cleanly into the Marketplace catalog and Item Builder without interrupting other modules' compendium data.
- **Resilient Catalog Recovery**: If a temporary loading hiccup ever occurs while building the item catalog, the Marketplace now recovers cleanly on the next open instead of staying stuck.

Update directly in Foundry VTT via the **Add-on Modules** tab!
More info & modules at **https://shadowplays.de/module/sr5-marketplace** 🎲⚡

---

## [14.006.3] - 2026-11-29

A smooth stability and performance update keeping your multiplayer sessions lag-free and the quick-search bar rock solid! ✨

### 🎲 What's New & Fixed
- **Smoother Multiplayer Performance**: Resolved repeated background UI refreshes during multiplayer play so token movements and group activity no longer cause lag spikes.
- **Jitter-Free Quick-Search Bar**: Fixed visual flickering and positioning jumps when opening, resizing, or collapsing the sidebar and game windows.
- **Stable Search & Typing**: Hovering near the edges of the floating search bar no longer causes it to open and close repeatedly, and your typed search stays open even while cart badges update in the background.
- **Cleaner Character & NPC Creation**: Resolved compatibility warnings when generating characters and NPCs so everything runs smoothly on Foundry v14 and beyond.

Update directly in Foundry VTT via the **Add-on Modules** tab!
More info & modules at **https://shadowplays.de/module/sr5-marketplace** 🎲⚡

---

## [14.006.2] - 2026-11-17

🎲 **What's New & Fixed:**
• **Dedicated Ammunition Category**: Added a dedicated Ammo / Ammunition filter to the Marketplace Type dropdown, letting players and GMs easily browse, filter, and purchase all ammunition types directly from the catalogue.
• **Seamless MarketShouter Navigation**: Searching for or selecting ammunition, vehicles, or drones in the quick-search bar now instantly navigates directly to the matching category view.
• **Readable Dark Mode Chat**: Fixed dark, hard-to-read text, headings, and buttons in the chat log and message box when playing in Dark Mode or using the Shadows Theme.

Update directly in Foundry VTT via the **Add-on Modules** tab!
More info & modules at **https://shadowplays.de** 🎲⚡

---

## [14.006.1] - 2026-10-02

### 🐛 Bug Fixes
* **Minor Bug Fixes**:
  * Resolved minor display and styling bugs to ensure smooth compatibility across the system.

---

## [14.006.0] - 2026-09-28

### 🚀 **What's New in v14.006.0**

Hey chummers! Here's what just dropped in this update:

#### ✨ **New Features & Improvements**
* **Custom Compendium Save Destinations** 📦
  * GMs can now pick specific compendium packs as save targets for custom items and vehicles. Target compendiums auto-unlock on save.
* **Instant Marketplace Catalog Sync** ⚡
  * Newly built items and vehicles now appear in the marketplace and cart immediately—no page refresh or server restart needed.
* **System DataModel & Active Effect Mapping** ⚙️
  * Full integration with `SystemDataMapperService`. Items, vehicles, and active effects are automatically mapped and normalized to SR5 0.38+ / Foundry v14 standards with linked `system.targets` and `system.changes`.

#### 🎨 **UI & Polish**
* **Unified Cyberpunk Theme** 🖌️
  * High-contrast dark orange styling across the Marketplace, Item Builder, Preview cards, and Settings.
* **Smarter MarketShouter Bar** 📱
  * The quick-access capsule bar automatically recedes behind active modals so it never obstructs your workspace.

#### 🐛 **Bug Fixes**
* **Auto-Loading Modifications**: Selecting weapons, armor, or vehicles that already have mods now properly populates them into the builder slots right away.
* **Cart & Totals Accuracy**: Custom item modifications, combined availabilities, and prices now transfer into the cart without getting lost or reset.
* **Preview Cleanups**: Fixed cases where cost and availability objects could render as raw text in preview sheets.
* **Startup Stability**: Resolved a system API bridge initialization race condition during initial load.

---

## [14.005.1] - 2026-09-20

### Fixed
- **Marketplace Purchasing & Cart**:
  - Resolved an issue that prevented purchasing items or adding them to the shopping cart.
- **Compendium Sources Settings**:
  - Resolved a problem where disabling all compendiums in the Compendium Sources configuration window would reset and re-enable them upon saving.
- **Shop Actor Inventory Deletion**:
  - Fixed an issue where removing an item from a shop's inventory on the canvas appeared to succeed in the confirmation dialog, but the item remained visible on the sheet. Deletions and inventory changes now persist reliably and update the sheet immediately.

---

## [14.005.0] - 2026-09-17

### Added
- **Global Marketplace Search Filter Presets**:
  - Gamemasters can now save active search tags as global default filters for the marketplace using an inline "Save Global" button directly beside the search tags (#105).
  - Players automatically inherit these default search tags when browsing the marketplace.
  - Global default tags are badged with a globe icon and distinct gold border. Players can add and dismiss their own temporary search tags while global tags remain active and protected (#105).
- **Compendium Sources Configuration Window**:
  - Added a dedicated "Compendium Sources" manager accessible directly from module settings, allowing GMs to choose exactly which compendium packs and world items appear in the marketplace (#105).
  - Compendiums are displayed as clean cards featuring item breakdowns across **Weapons**, **Armor**, **Gear**, **Vehicles**, and **Total Items**, alongside simple toggle switches (#105).
  - Includes instant search filtering and "Select All" / "Deselect All" convenience buttons (#105).

### Fixed
- **Shop Inventory Seeding Accordion & Scroll**:
  - Resolved an issue when populating shop inventory where selecting an item would collapse the inventory section and reset your scroll position (#106).
  - Fixed a display bug that showed "undefined Matches" in the shop inventory search bar (#106).

---

## [14.004.1] - 2026-09-05

### Improved
- **World Load Performance**: Drastically reduced initial loading times when entering a game world, ensuring smooth startup even in worlds with extensive item compendiums and large item catalogs (#102).
- **Instant Interface Availability**: The Marketplace search bar and top-bar UI controls now load and display immediately upon joining the game, allowing players and GMs to interact with the interface right away while background caching completes seamlessly.
- **Responsive Shop Caching**: Optimized catalog indexing and shop item processing for faster responsiveness when browsing inventory collections.
- **Module & API Documentation Expansion**: Comprehensive update across all module documentation pages to align with version 14.004.1 capabilities, including a dedicated [`credstick.md`](./documentation/credstick.md) guide and updated developer guides linked from the [Documentation Main Overview](./documentation/main.md).

---

## [14.004.0] - 2026-08-28

### Added
- **Marketplace Equipment Sheet Extension & Credstick Integration**:
  - Implemented `MarketplaceEquipmentSheet` extending system `SR5ItemSheet` registered on `ready` hook.
  - Added Credstick header and footer partial templates with "Is Credstick" toggle, type selector (Standard, Silver, Gold, Platinum, Ebony), and balance tracker widget.
  - Automatic synchronization of item cost, rating, and availability when credstick configuration updates.
  - Integrated `CredstickService` for deducting funds from credsticks in inventory during marketplace checkout with dynamic red over-capacity balance warning indicator.
- **Payment Source Localisation & UI Refinement**:
  - Added missing `PaymentSource` and `NuyenCash` localization keys (`Konto` / `Account`).
  - Icon-only wallet label with native `title` attribute.
  - Custom theme-aware styling for `<select>` and `<option>` popup lists for Dark and Light modes.
- **Order Review GM Editing & Calculation Improvements**:
  - User ID dataset fallback (`{{#if this.user.id}}...`) and change event listener delegation preventing input resets.
  - Automatic dynamic recalculation of pending request totals and minimum floor (`effectiveRating >= 1`) for rating 0 items.
  - Bypassed money overrule setting requirements when GM approval workflow is disabled.
- **NPC Actor Creation & Archetype Smart-Default**:
  - Added a dedicated "Is NPC" (`isNpc`) toggle under the Actor Type selector for character actors.
  - Selecting any quick-build archetype automatically defaults `isNpc = true` (checked), while blank actor creation defaults to `false`.
  - Sets `system.is_npc: true|false` on the created Actor document for both standard creation and archetype imports.
- **Corporate Flavoring & NPC Generator**:
  - Support for selecting a Corporate Flavor across 10 Megacorps (Ares, Aztechnology, Evo, Horizon, Mitsuhama, NeoNET, Renraku, Saeder-Krupp, Shiawase, Wuxing) when creating NPCs.
  - Spells, weapons, armors, and gear adapt dynamically to match corporate paradigms and preferences.
- **Professional Level & Cyberware Scaling**:
  - Introduced Professional Rating Level scaling (Levels 1 through 6).
  - Cyberware and bioware automatically scale in grade (`standard`, `alpha`, `beta`, `delta`) with dynamic essence and cost multipliers.
- **NPC Datasets & Templates**:
  - Integrated `NPCTemplate.enc.mjs` and `chummer-corp-mapping.enc.mjs` for template parsing and item mapping.
- **MarketShouter Extension API & Readiness Hook**:
  - Added `MarketplaceAPI.registerShouterButton(id, config)` and `game.sr5marketplace.api.registerShouterButton` allowing third-party modules and custom macros to inject action buttons into the MarketShouter capsule bar.
  - Emits the `sr5marketplaceReady` hook when the module API and item index initialization complete.
- **GM Whisper Chat Setting for Quick Build**:
  - Registered `quickBuildWhisperGM` world setting in module settings (default `false`) with English and German localizations.
  - When enabled, character quick build sends whispered summary cards directly to GM users only.
- **Shop Actor Sheet Factory / Workshop Settings**:
  - Added factory toggle (`system.shop.isFactory`) and factory rating input (1-6) directly to the Shop Actor sheet management UI.
- **Handlebars Partial Templates**:
  - Extracted HTML string construction from JavaScript into dedicated Handlebars partial templates (`character-description.html` and `character-chat-card.html`).

### Changed
- **CSS Utility Collision Protection**:
  - Added CSS protection rule (`.sr5v2 .list-item { display: flex !important; }`) in `styles/marketplace.css` to prevent Tailwind CSS utility collision.
  - Hidden cost and availability scaling checkboxes in Edit Mode specifically on credstick item sheets.
- **Active Effects Alignment (Shadowrun 5e System 0.37.0+)**:
  - Aligned all active effects across the builder and marketplace applications with the latest system active effects architecture (multi-target routing, filters, dynamic change values).
- **ApplicationV2 Refactoring**:
  - Fully migrated `SR5CreateActorApp` to modern Foundry `ApplicationV2` with declarative static actions and form event delegation.
- **UI & Typography Polish**:
  - Removed all forced `text-transform: uppercase` rules across the actor creator, preserving natural title and sentence casing.
  - Refined `.checkbox-custom` to exact 14x14px dimensions matching Compendium Browser styling (crisp dark unchecked square, gold-filled checked square with checkmark).

### Fixed
- **Foundry VTT v14 Sheet Initialization Lifecycle**:
  - Fixed `CONFIG.Item.sheetClasses` timing issue by moving equipment sheet registration to `Hooks.on("ready")`.
  - Added strict `this.item?.type === "equipment"` type checks.
- **Archetype Importer Skills Metadata**:
  - Resolved `TypeError: Cannot read properties of undefined (reading 'trim')` by establishing comprehensive `SKILL_METADATA` map in `constants.mjs` ensuring attributes, English attribute names, and skill categories are always populated for character import.
- **Localization Resolution**:
  - Fixed missing localization keys (`SR5Marketplace.Factory.Workshop`, `SR5Marketplace.Marketplace.Shop.MatrixHost`, `SR5Marketplace.Marketplace.Shop.Employees`, and `OutOfStockWarning`).

---

## [14.003.0] - 2026-08-24

### Added
- Initial 14.003 release foundation.

---

## [14.002.0] - 2026-07-28

### Added
- **MarketShouter Floating Action Capsule Bar**: Floating UI component providing quick access to shop opening, shopping cart, item builder, and GM approvals.
- **Item Builder & Custom Item Workflows**: Interactive workspace for assembling custom Shadowrun items with cost, availability, and essence calculations.

---

## [14.000.0] - 2026-07-25

### Added
- **Foundry VTT v12/v14 Compatibility Update**: Refactored application sheets to `ApplicationV2` architecture.
- **In-Game Marketplace Core**: Shop Actor integration, matrix host linking, customer cart management, and GM approval workflows.
