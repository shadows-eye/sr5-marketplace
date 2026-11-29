// --- IMPORT PRE-INSTANTIATED SERVICES FROM BARREL FILE ---
import '../styles/marketplace.css';
import {
    MODULE_ID,
    SHOP_ACTOR_TYPE,
    parseAvailability,
    LocalizationService,
    registerBasicHelpers
} from './lib/_module.mjs';
import { defineShopActorClass } from '../models/actor/shopActor.mjs';
/**
 * @services Holds all services in a folder namespaced imported.
 * @example services.basketService
 */
import * as services from './services/_module.mjs';

// Re-export instances/classes as well ONLY IF you need them available globally 
// to other modules/scripts that import marketHooks directly.
export { services };
export const {
    actorItemServices,
    basketService,
    purchaseService,
    indexService,
    builderStateService,
    deliveryTimeService,
    diceHelperService,
    themeService,
    systemDataMapperService,
    systemDataModel,
    SystemDataModel,
    ItemDataServices,
    MarketplaceSettingsService,
    AppTestFlagService,
    PurchaseService,
    BasketService
} = services;
export { ItemBuilderApp };

import { inGameMarketplace } from "./apps/inGameMarketplace.mjs";
import { MarketplaceSettingsApp } from "./apps/MarketplaceSettingsApp.mjs";
import { CompendiumSettingsApp } from "./apps/CompendiumSettingsApp.mjs";
import { MarketShouterApp } from "./apps/marketshouter.mjs";
import { registerShopRegionHooks } from "./apps/documents/sceneRegions/shopRegions.mjs";
import { ShopActorSheet } from "../sheets/ShopActorSheet.mjs";
import { getMarketplaceEquipmentSheetClass } from "../sheets/MarketplaceEquipmentSheet.mjs";
// --- 4. API IMPORTS ---
import { MarketplaceAPI, SR5SystemAPI } from './API/_module.mjs';
import { ItemBuilderApp } from "./apps/ItemBuilderApp.mjs";
import { BuildTestApp } from "./apps/documents/dialog/BuildTestApp.mjs";
import { SR5CreateActorApp } from "./apps/SR5CreateActorApp.mjs";
import { AppDialogBuilder } from "./apps/documents/dialog/AppDialogBuilder.mjs";
import { registerMarketplaceTour } from "./tours/marketplaceTour.mjs";



// --- HOOKS SECTION ---

// Register helpers and templates
const initializeTemplates = () => {
    console.log("SR5 Marketplace | Registering templates and helpers...");
    registerBasicHelpers();

    foundry.applications.handlebars.loadTemplates([
        "modules/sr5-marketplace/templates/apps/createActor/create-actor.html",
        "modules/sr5-marketplace/templates/apps/createActor/partials/character-description.html",
        "modules/sr5-marketplace/templates/apps/createActor/partials/character-chat-card.html",
        "modules/sr5-marketplace/templates/apps/inGameMarketplace/partials/shop.html",
        "modules/sr5-marketplace/templates/apps/inGameMarketplace/partials/orderReview.html",
        "modules/sr5-marketplace/templates/apps/inGameMarketplace/partials/marketplaceUserActor.html",
        "modules/sr5-marketplace/templates/documents/items/libraryItem.html",
        "modules/sr5-marketplace/templates/apps/inGameMarketplace/partials/shoppingCart.html",
        "modules/sr5-marketplace/templates/apps/marketplace-settings/marketplace-settings.html",
        "modules/sr5-marketplace/templates/apps/marketplace-settings/partials/settings-card.html",
        "modules/sr5-marketplace/templates/documents/actor/partials/shop-header.html",
        "modules/sr5-marketplace/templates/documents/actor/partials/shop-skills.html",
        "modules/sr5-marketplace/templates/documents/actor/partials/shop-inventory.html",
        "modules/sr5-marketplace/templates/documents/actor/partials/shop-management.html",
        "modules/sr5-marketplace/templates/documents/items/itemPreviewApp/item-preview.html",
        "modules/sr5-marketplace/templates/apps/inGameMarketplace/partials/AvailabilityDialog.html",
        "modules/sr5-marketplace/templates/apps/itemBuilder/partials/Builder.html",
        "modules/sr5-marketplace/templates/documents/tests/BuildTestDialog.html",
        "modules/sr5-marketplace/templates/apps/itemBuilder/partials/ItemDetails.html",
        "modules/sr5-marketplace/templates/apps/itemBuilder/partials/vehicleDetails.html",
        "modules/sr5-marketplace/templates/apps/itemBuilder/partials/Workshop.html",
        "modules/sr5-marketplace/templates/apps/itemBuilder/partials/multi-select.html",
        "modules/sr5-marketplace/templates/apps/marketshouter/marketshouter.html",
        "modules/sr5-marketplace/templates/chat/chatMessageRequest.html",
        "modules/sr5-marketplace/templates/chat/orderConfirmation.html",
        "modules/sr5-marketplace/templates/chat/orderConfirmationPhone.html",
        "modules/sr5-marketplace/templates/chat/orderRejection.html",
        "modules/sr5-marketplace/templates/chat/orderRejectionPhone.html"
    ]);
};

// Render review tab on chat button click
Hooks.on("renderChatMessageHTML", (message, html, data) => {
    const htmlElement = html instanceof HTMLElement ? html : html[0];
    if (!htmlElement) return;

    const requestCard = htmlElement.querySelector(".shopping-basket-summary");
    if (requestCard) {
        if (!game.user.isGM) {
            // Remove the button entirely for players so they never see it
            const btn = requestCard.querySelector(".review-request-button");
            btn?.remove();
            requestCard.querySelector(".card-buttons")?.remove();
        } else {
            // For GM, ensure the button exists and has the listener attached
            let btn = requestCard.querySelector(".review-request-button");
            if (!btn) {
                const requestId = requestCard.getAttribute("data-request-id");
                if (requestId) {
                    let cardButtons = requestCard.querySelector(".card-buttons");
                    if (!cardButtons) {
                        cardButtons = document.createElement("div");
                        cardButtons.classList.add("card-buttons");
                        requestCard.appendChild(cardButtons);
                    }
                    cardButtons.innerHTML = `<button class="button review-request-button" data-request-id="${requestId}">${game.i18n.localize('SR5Marketplace.Marketplace.OrderReview.ReviewAndConfirm')}</button>`;
                    btn = cardButtons.querySelector(".review-request-button");
                }
            }
            if (btn) {
                const newBtn = btn.cloneNode(true);
                btn.parentNode.replaceChild(newBtn, btn);
                newBtn.addEventListener("click", (event) => {
                    event.preventDefault();
                    let marketplace = foundry.applications.instances.get("inGameMarketplace");
                    if (!marketplace) {
                        marketplace = new inGameMarketplace({});
                    }
                    marketplace.tabGroups.main = "orderReview";
                    marketplace.render(true);
                });
            }
        }
    }
});
// Initialize module settings
const initializeSettings = () => {
    console.log("SR5 Marketplace | Initializing settings...");

    game.settings.register("sr5-marketplace", "resetItemLoad", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ResetItemLoad.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ResetItemLoad.hint"),
        scope: "world",
        config: false,
        // This setting is not meant to be user-configurable in the UI for now
        // but can be toggled programmatically or via console
        type: Boolean,
        default: false,
        restricted: true,
        onChange: (value) => {
            console.log(`Reset Item Load setting changed: ${value}`);
            window.location.reload();
        },
    });

    game.settings.register("sr5-marketplace", "approvalWorkflow", {
        name: "SR5Marketplace.Marketplace.Settings.ApprovalWorkflow.name",
        hint: "SR5Marketplace.Marketplace.Settings.ApprovalWorkflow.hint",
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "allowGmOverruleMoney", {
        name: "SR5Marketplace.Marketplace.Settings.AllowGmOverruleMoney.name",
        hint: "SR5Marketplace.Marketplace.Settings.AllowGmOverruleMoney.hint",
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "allowOverrideModLimits", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.AllowOverrideModLimits.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.AllowOverrideModLimits.hint"),
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "overrideModLimitsThresholdIncrease", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.OverrideModLimitsThresholdIncrease.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.OverrideModLimitsThresholdIncrease.hint"),
        scope: "world",
        config: true,
        type: Number,
        default: 0,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "chatRequestEnabled", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatRequestEnabled.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatRequestEnabled.hint"),
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "chatRejectionEnabled", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatRejectionEnabled.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatRejectionEnabled.hint"),
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "chatApprovalEnabled", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatApprovalEnabled.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ChatApprovalEnabled.hint"),
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        restricted: true,
    });

    const isSmartphoneActive = !!game.modules.get('smartphone-widget')?.active;
    game.settings.register("sr5-marketplace", "sendToSmartphone", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.SendToSmartphone.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.SendToSmartphone.hint"),
        scope: "world",
        config: isSmartphoneActive,
        type: Boolean,
        default: false,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "karmaCostForSpell", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.KarmaSpell.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.KarmaSpell.hint"),
        scope: "world",
        config: true,
        type: Number,
        default: 5,
        restricted: true,
    });

    game.settings.register("sr5-marketplace", "karmaCostForComplexForm", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.KarmaComplexForm.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.KarmaComplexForm.hint"),
        scope: "world",
        config: true,
        type: Number,
        default: 5,
        restricted: true,
    });
    game.settings.register("sr5-marketplace", "itemTypeBehaviors", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.ItemTypeBehaviors.name"),
        scope: "world",
        config: false, // Hidden from the default menu
        type: Object,
        default: {}
    });
    game.settings.register("sr5-marketplace", "openSettingsMenu", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.Menu.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.Menu.hint"),
        scope: "world",
        config: true, // This makes the setting appear in the menu
        restricted: true,
        type: Object, // Use a simple type
        default: {
            "armor": "single",
            "ammo": "stack",
            "action": "unique",
            "adept_power": "unique",
            "complex_form": "unique",
            "critter_power": "unique",
            "cyberware": "unique",
            "echo": "unique",
            "modification": "stack",
            "quality": "unique",
            "spell": "unique",
            "sprite_power": "unique"
        }
    });

    game.settings.register("sr5-marketplace", "allowedCompendiums", {
        name: "SR5Marketplace.CompendiumSettings.AllowedCompendiums.name",
        hint: "SR5Marketplace.CompendiumSettings.AllowedCompendiums.hint",
        scope: "world",
        config: false,
        type: Array,
        default: null,
        onChange: () => {
            game.sr5marketplace?.api?.itemData?.invalidateCache();
        }
    });

    game.settings.register("sr5-marketplace", "allowWorldItemsInMarket", {
        name: "SR5Marketplace.CompendiumSettings.AllowWorldItems.name",
        hint: "SR5Marketplace.CompendiumSettings.AllowWorldItems.hint",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        onChange: () => {
            game.sr5marketplace?.api?.itemData?.invalidateCache();
        }
    });

    game.settings.register("sr5-marketplace", "globalDefaultFilterTags", {
        name: "SR5Marketplace.UI.GlobalDefaultFilterTags.name",
        scope: "world",
        config: false,
        type: Array,
        default: []
    });

    game.settings.register("sr5-marketplace", "openCompendiumSettingsMenu", {
        name: game.i18n.localize("SR5Marketplace.CompendiumSettings.Menu.name"),
        hint: game.i18n.localize("SR5Marketplace.CompendiumSettings.Menu.hint"),
        scope: "world",
        config: true,
        restricted: true,
        type: Object,
        default: {}
    });

    game.settings.register("sr5-marketplace", MarketplaceSettingsService.SETTING_CUSTOM_ITEM_COMPENDIUM, {
        name: game.i18n.localize("SR5Marketplace.CompendiumSettings.CustomItemCompendium.name"),
        hint: game.i18n.localize("SR5Marketplace.CompendiumSettings.CustomItemCompendium.hint"),
        scope: "world",
        config: true,
        restricted: true,
        type: String,
        default: "world",
        choices: MarketplaceSettingsService.getItemCompendiumChoices(),
        onChange: async (value) => {
            if (value && value !== "world" && typeof game !== "undefined" && game.packs) {
                const pack = game.packs.get(value);
                if (pack?.locked) {
                    try {
                        await pack.configure({ locked: false });
                        console.log(`SR5 Marketplace | Automatically unlocked compendium: ${pack.metadata.label}`);
                    } catch (err) {
                        console.warn(`SR5 Marketplace | Could not unlock compendium ${value}:`, err);
                    }
                }
            }
            MarketplaceSettingsService.invalidateItemCache();
        }
    });

    game.settings.register("sr5-marketplace", MarketplaceSettingsService.SETTING_CUSTOM_VEHICLE_COMPENDIUM, {
        name: game.i18n.localize("SR5Marketplace.CompendiumSettings.CustomVehicleCompendium.name"),
        hint: game.i18n.localize("SR5Marketplace.CompendiumSettings.CustomVehicleCompendium.hint"),
        scope: "world",
        config: true,
        restricted: true,
        type: String,
        default: "world",
        choices: MarketplaceSettingsService.getVehicleCompendiumChoices(),
        onChange: async (value) => {
            if (value && value !== "world" && typeof game !== "undefined" && game.packs) {
                const pack = game.packs.get(value);
                if (pack?.locked) {
                    try {
                        await pack.configure({ locked: false });
                        console.log(`SR5 Marketplace | Automatically unlocked compendium: ${pack.metadata.label}`);
                    } catch (err) {
                        console.warn(`SR5 Marketplace | Could not unlock compendium ${value}:`, err);
                    }
                }
            }
            MarketplaceSettingsService.invalidateItemCache();
        }
    });

    game.settings.register("sr5-marketplace", "availabilityTestRule", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.hint"),
        scope: "world",
        config: true, // This makes it visible in the settings menu
        restricted: true, // Only GMs can change it
        type: String, // The setting will store the key of the chosen option (e.g., "opposed")
        choices: {
            // The keys here are what will be saved in the setting
            "raw": game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.choices.raw"),
            "opposed": game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.choices.opposed"),
            "simple": game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.choices.simple"),
            "extended": game.i18n.localize("SR5Marketplace.Marketplace.Settings.AvailabilityRule.choices.extended")
        },
        default: "raw", // The default rule will be the core RAW Test
    });

    game.settings.register("sr5-marketplace", "enablePremiumThemes", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.PremiumThemes.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.PremiumThemes.hint"),
        scope: "world",
        config: true,
        restricted: true,
        type: Boolean,
        default: false,
    });

    game.settings.register("sr5-marketplace", "marketshouterPosition", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.MarketshouterPosition.Name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.MarketshouterPosition.Hint"),
        scope: "client",
        config: true,
        type: String,
        choices: {
            "top-right": game.i18n.localize("SR5Marketplace.Marketplace.Settings.MarketshouterPosition.TopRight"),
            "top-center": game.i18n.localize("SR5Marketplace.Marketplace.Settings.MarketshouterPosition.TopCenter"),
            "bottom-left": game.i18n.localize("SR5Marketplace.Marketplace.Settings.MarketshouterPosition.BottomLeft")
        },
        default: "top-right",
        onChange: () => {
            MarketShouterApp.renderApp({ force: true });
        }
    });

    game.settings.register("sr5-marketplace", "quickBuildWhisperGM", {
        name: game.i18n.localize("SR5Marketplace.Marketplace.Settings.QuickBuildWhisperGM.name"),
        hint: game.i18n.localize("SR5Marketplace.Marketplace.Settings.QuickBuildWhisperGM.hint"),
        scope: "world",
        config: true,
        restricted: true,
        type: Boolean,
        default: false,
    });

    const slotCategories = ["drive", "protection", "weapons", "body", "electronics", "cosmetic"];
    for (const cat of slotCategories) {
        const capCat = cat.charAt(0).toUpperCase() + cat.slice(1);
        game.settings.register("sr5-marketplace", `slotOverride_${cat}`, {
            name: game.i18n.localize(`SR5Marketplace.Marketplace.Settings.SlotOverride${capCat}.name`),
            hint: game.i18n.localize(`SR5Marketplace.Marketplace.Settings.SlotOverride${capCat}.hint`),
            scope: "world",
            config: true,
            type: Number,
            default: 0,
            restricted: true,
        });
    }

    registerShopRegionHooks();
};

/**
 * This hook injects our custom button into the settings menu using standard JavaScript.
 */
Hooks.on("renderSettingsConfig", (app, html, data) => {
    MarketplaceSettingsService.updateCompendiumSettingChoices();

    // 'html' is a standard HTMLElement.
    const settingInput = html.querySelector(`[name="sr5-marketplace.openSettingsMenu"]`);
    if (!settingInput) return;

    const settingGroup = settingInput.closest(".form-group");
    if (!settingGroup) return;

    const formFields = settingGroup.querySelector(".form-fields");
    if (!formFields) return;

    // Hide the placeholder's original input element.
    settingInput.style.display = "none";

    // --- Button Injection ---
    const buttonClass = "sr5-marketplace-settings-button";
    if (!formFields.querySelector(`.${buttonClass}`)) {
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add(buttonClass);
        button.innerHTML = `<i class="fas fa-cogs"></i> ${game.i18n.localize("SR5Marketplace.Marketplace.Settings.Menu.buttonLabel")}`;

        button.addEventListener("click", () => {
            new MarketplaceSettingsApp().render(true);
        });

        formFields.appendChild(button);
    }

    // --- CORRECTED Tag Display Logic ---

    // Remove any existing summary to prevent it from duplicating on re-render.
    const existingSummary = settingGroup.parentElement.querySelector('.behavior-summary');
    if (existingSummary) existingSummary.remove();

    // 1. Get ALL types from the indexed item data, just like the settings app does.
    const allItems = game.sr5marketplace.api.itemData.getItems();
    const allTypes = [...new Set(allItems.map(item => item.type))].sort();

    // 2. Get the saved behaviors.
    const behaviors = game.settings.get("sr5-marketplace", "itemTypeBehaviors");

    if (allTypes.length > 0) {
        const summaryContainer = document.createElement("div");
        summaryContainer.classList.add("behavior-summary");

        // 3. Loop through the COMPLETE list of all types.
        for (const type of allTypes) {
            // Filter out internal types that we don't want to show.
            if (["base"].includes(type)) continue;

            const behavior = behaviors[type] || 'single'; // Default to 'single'

            const tag = document.createElement("span");
            tag.classList.add("behavior-tag", behavior);
            tag.textContent = type; // The CSS will handle capitalizing.
            switch (behavior) {
                case "unique":
                    tag.title = game.i18n.localize("SR5Marketplace.Marketplace.Settings.CategoryUnique");
                    break;
                case "stack":
                    tag.title = game.i18n.localize("SR5Marketplace.Marketplace.Settings.StackingItems");
                    break;
                case "single":
                    tag.title = game.i18n.localize("SR5Marketplace.Marketplace.Settings.SingleItems");
                    break;
            }
            summaryContainer.appendChild(tag);
        }

        // Place the summary container after the entire form group for correct layout.
        settingGroup.after(summaryContainer);
    }

    // --- Compendium Settings Button Injection ---
    const compSettingInput = html.querySelector(`[name="sr5-marketplace.openCompendiumSettingsMenu"]`);
    if (compSettingInput) {
        const compGroup = compSettingInput.closest(".form-group");
        if (compGroup) {
            const compFields = compGroup.querySelector(".form-fields");
            if (compFields) {
                compSettingInput.style.display = "none";
                const compBtnClass = "sr5-marketplace-compendium-settings-button";
                if (!compFields.querySelector(`.${compBtnClass}`)) {
                    const compButton = document.createElement("button");
                    compButton.type = "button";
                    compButton.classList.add(compBtnClass, "btn-action-small");
                    compButton.innerHTML = `<i class="fa-solid fa-boxes-stacked"></i> ${game.i18n.localize("SR5Marketplace.CompendiumSettings.Menu.buttonLabel") || "Configure Marketplace Compendiums"}`;
                    compButton.addEventListener("click", () => {
                        new CompendiumSettingsApp().render(true);
                    });
                    compFields.appendChild(compButton);
                }
            }
        }
    }
});

function safeAddChoice(owner, propName, choiceKey, choiceVal) {
    if (!owner || !owner[propName]) return;
    try {
        let choices = owner[propName];
        if (!Object.isExtensible(choices)) {
            if (Array.isArray(choices)) {
                owner[propName] = [...choices];
            } else {
                owner[propName] = { ...choices };
            }
        }

        if (Array.isArray(owner[propName])) {
            if (!owner[propName].includes(choiceKey)) {
                owner[propName].push(choiceKey);
            }
        } else {
            owner[propName][choiceKey] = choiceVal;
        }
    } catch (err) {
        console.warn(`SR5 Marketplace | Failed to add choice to ${propName}:`, err);
    }
}

let isConfigureUIWrapped = false;
function wrapConfigureUI() {
    if (isConfigureUIWrapped) return;
    if (typeof game === "undefined" || typeof game.configureUI !== "function") return;

    const originalConfigureUI = game.configureUI;
    game.configureUI = function (config) {
        services.ThemeService.clearCustomInterfaceClasses();

        // Call core configureUI
        const result = originalConfigureUI.call(this, config);

        // Ensure custom themes inherit Foundry core dark/light base variables on body and interface elements
        services.ThemeService.syncCustomInterfaceThemes(config);

        // Dynamically apply theme changes to active custom applications
        if (typeof foundry !== "undefined" && foundry.applications?.instances) {
            for (const app of foundry.applications.instances.values()) {
                const isMarketplace = app.constructor.name === "inGameMarketplace";
                const isItemBuilder = app.constructor.name === "ItemBuilderApp";
                const isShopSheet = app.constructor.name === "ShopActorSheet";

                if (isMarketplace || isItemBuilder || isShopSheet) {
                    if (app.element) {
                        app.element.classList.remove(...services.ThemeService.ALL_THEME_CLASSES);

                        let newTheme = "shadows-theme";
                        const appColorTheme = config?.colorScheme?.applications;

                        if (isShopSheet && app.document) {
                            const sheetTheme = foundry.applications.apps.DocumentSheetConfig.getSheetThemeForDocument(app.document);
                            newTheme = sheetTheme
                                ? services.ThemeService.normalizeThemeClass(sheetTheme)
                                : services.ThemeService.normalizeThemeClass(appColorTheme || "dark");
                        } else if (isMarketplace) {
                            newTheme = app.constructor._getThemeFromSetting(app.shopActorUuid);
                        } else {
                            newTheme = appColorTheme
                                ? services.ThemeService.normalizeThemeClass(appColorTheme)
                                : "shadows-theme";
                        }

                        app.element.classList.add(newTheme);
                        // Make sure custom light themes inherit base light styles
                        if (newTheme === "theme-silicon" || newTheme === "theme-neon-light") {
                            app.element.classList.add("theme-light");
                        }

                        if (app.options?.classes) {
                            app.options.classes = app.options.classes.filter(c => !services.ThemeService.ALL_THEME_CLASSES.includes(c));
                            app.options.classes.push(newTheme);
                            if (newTheme === "theme-silicon" || newTheme === "theme-neon-light") {
                                app.options.classes.push("theme-light");
                            }
                        }

                        app.render({ force: false });
                    }
                }
            }
        }

        return result;
    };
    isConfigureUIWrapped = true;
}

function injectThemeChoices() {
    try {
        wrapConfigureUI();

        const enablePremium = typeof game !== "undefined" && game.settings?.settings?.has("sr5-marketplace.enablePremiumThemes")
            ? game.settings.get("sr5-marketplace", "enablePremiumThemes")
            : true;

        const themesToInject = [
            { key: "shadows-theme", label: "SR5Marketplace.Themes.ShadowsTheme" }
        ];

        if (enablePremium) {
            themesToInject.push(
                { key: "neon", label: "SR5Marketplace.Themes.Neon" },
                { key: "neon-light", label: "SR5Marketplace.Themes.NeonLight" },
                { key: "silicon", label: "SR5Marketplace.Themes.Silicon" }
            );
        }

        if (typeof CONFIG !== "undefined" && CONFIG.ui?.menu) {
            if (!CONFIG.ui.menu.classes) {
                CONFIG.ui.menu.classes = [];
            }
            if (Array.isArray(CONFIG.ui.menu.classes)) {
                if (!CONFIG.ui.menu.classes.includes("shadows-theme")) CONFIG.ui.menu.classes.push("shadows-theme");
                if (!CONFIG.ui.menu.classes.includes("theme-shadows")) CONFIG.ui.menu.classes.push("theme-shadows");
                if (enablePremium) {
                    if (!CONFIG.ui.menu.classes.includes("theme-neon")) CONFIG.ui.menu.classes.push("theme-neon");
                    if (!CONFIG.ui.menu.classes.includes("theme-neon-light")) CONFIG.ui.menu.classes.push("theme-neon-light");
                    if (!CONFIG.ui.menu.classes.includes("theme-silicon")) CONFIG.ui.menu.classes.push("theme-silicon");
                }
            }

            try {
                const originalDefaultOptions = CONFIG.ui.menu.DEFAULT_OPTIONS || {};
                const originalClasses = originalDefaultOptions.classes || [];
                const extraClasses = ["shadows-theme", "theme-shadows"];
                if (enablePremium) {
                    extraClasses.push("theme-neon", "theme-neon-light", "theme-silicon");
                }
                const newClasses = [...new Set([...originalClasses, ...extraClasses])];

                Object.defineProperty(CONFIG.ui.menu, "DEFAULT_OPTIONS", {
                    get() {
                        return {
                            ...originalDefaultOptions,
                            classes: newClasses
                        };
                    },
                    configurable: true
                });
            } catch (e) {
                console.warn("SR5 Marketplace | Failed to override CONFIG.ui.menu.DEFAULT_OPTIONS classes:", e);
            }
        }

        // Try to inject into the UIConfig class schema directly (early and late)
        if (typeof foundry !== "undefined" && foundry.applications?.settings?.menus?.UIConfig?.schema) {
            const schema = foundry.applications.settings.menus.UIConfig.schema;
            if (schema.fields) {
                const appField = schema.fields.colorScheme?.fields?.applications;
                if (appField) {
                    for (const theme of themesToInject) {
                        safeAddChoice(appField, "choices", theme.key, theme.label);
                    }
                }
                const intField = schema.fields.colorScheme?.fields?.interface;
                if (intField) {
                    for (const theme of themesToInject) {
                        safeAddChoice(intField, "choices", theme.key, theme.label);
                    }
                }
            }
        }

        // Try to inject into the game settings registry (post-init / setup / ready)
        if (typeof game !== "undefined" && game.settings?.settings) {
            const uiConfigSetting = game.settings.settings.get("core.uiConfig");
            if (uiConfigSetting) {
                for (const theme of themesToInject) {
                    safeAddChoice(uiConfigSetting, "choices", theme.key, theme.label);
                }

                const schemaField = uiConfigSetting.type;
                if (schemaField && schemaField.fields) {
                    const appField = schemaField.fields.colorScheme?.fields?.applications;
                    if (appField) {
                        for (const theme of themesToInject) {
                            safeAddChoice(appField, "choices", theme.key, theme.label);
                        }
                    }
                    const intField = schemaField.fields.colorScheme?.fields?.interface;
                    if (intField) {
                        for (const theme of themesToInject) {
                            safeAddChoice(intField, "choices", theme.key, theme.label);
                        }
                    }
                }
            }
        }

        injectSheetThemeChoices(themesToInject);
    } catch (err) {
        console.warn("SR5 Marketplace | Failed to inject theme choices:", err);
    }
}

function injectSheetThemeChoices(themesToInject = null) {
    if (typeof CONFIG === "undefined" || !CONFIG.Actor?.sheetClasses) return;

    if (!themesToInject) {
        const enablePremium = typeof game !== "undefined" && game.settings?.settings?.has("sr5-marketplace.enablePremiumThemes")
            ? game.settings.get("sr5-marketplace", "enablePremiumThemes")
            : true;

        themesToInject = [
            { key: "shadows-theme", label: "SR5Marketplace.Themes.ShadowsTheme" }
        ];

        if (enablePremium) {
            themesToInject.push(
                { key: "neon", label: "SR5Marketplace.Themes.Neon" },
                { key: "neon-light", label: "SR5Marketplace.Themes.NeonLight" },
                { key: "silicon", label: "SR5Marketplace.Themes.Silicon" }
            );
        }
    }

    // Inject themes into Actor, Item, and other document sheet configurations
    const documentTypes = ["Actor", "Item", "JournalEntry", "RollTable", "Cards"];
    for (const docName of documentTypes) {
        const docConfig = CONFIG[docName];
        if (!docConfig || !docConfig.sheetClasses) continue;

        for (const subType in docConfig.sheetClasses) {
            const sheets = docConfig.sheetClasses[subType];
            if (!sheets) continue;

            for (const sheetId in sheets) {
                const sheetDesc = sheets[sheetId];
                if (sheetDesc && sheetDesc.themes) {
                    for (const theme of themesToInject) {
                        safeAddChoice(sheetDesc, "themes", theme.key, theme.label);
                    }
                }
            }
        }
    }
}

// Initialize the module on startup
Hooks.once("init", () => {
    console.log("SR5 Marketplace | Initializing module...");
    initializeSettings();
    injectThemeChoices();
    initializeTemplates();
    // Register the custom ShopActor class
    defineShopActorClass();

    // Override the default Actor creation dialog
    CONFIG.Actor.documentClass.createDialog = async function (data = {}, options = {}) {
        return new Promise((resolve) => {
            new SR5CreateActorApp({
                resolve,
                folder: data.folder || options.parent?.id || null,
                ...options
            }).render(true);
        });
    };

    // Override default Item creation dialog to filter out sr5-marketplace.basket
    const originalItemCreateDialog = CONFIG.Item.documentClass.createDialog;
    CONFIG.Item.documentClass.createDialog = function (data = {}, options = {}) {
        if (!options.types || options.types.length === 0) {
            options.types = Object.keys(CONFIG.Item.typeLabels || {}).filter(t => t !== "sr5-marketplace.basket");
        } else {
            options.types = options.types.filter(t => t !== "sr5-marketplace.basket");
        }
        return originalItemCreateDialog.call(this, data, options);
    };

    // Register the custom ShopActorSheet
    foundry.documents.collections.Actors.registerSheet("sr5-marketplace", ShopActorSheet, {
        types: [SHOP_ACTOR_TYPE],
        makeDefault: true,
        label: "SR5Marketplace.Marketplace.Shop.SheetName"
    });

    // Note: MarketplaceEquipmentSheet is registered during 'setup' hook to wait until system item sheets are fully loaded.


    // --- NEW API REGISTRATION ---
    // 1. Instantiate the main API container and assign it to the root
    game.sr5marketplace = new MarketplaceAPI();

    // 2. Nest all other API services under the '.api' property for compatibility with new code
    game.sr5marketplace.api = {
        system: new SR5SystemAPI(),
        itemData: services.itemDataServices,
        PurchaseService: services.PurchaseService,
        BasketService: services.BasketService,
        AppDialogBuilder: AppDialogBuilder,
        inGameMarketplace: inGameMarketplace,
        SR5CreateActorApp: SR5CreateActorApp,

        // 3. Instantiate your sub-APIs using the static properties
        marketplace: new MarketplaceAPI.Marketplace(),
        itemBuilder: new MarketplaceAPI.ItemBuilder(),
        factory: new MarketplaceAPI.Factory(),
        settings: services.MarketplaceSettingsService,
        CompendiumSettingsApp: CompendiumSettingsApp,
        systemDataModel: services.systemDataModel,
        SystemDataModel: services.SystemDataModel,
        systemDataMapper: services.systemDataMapperService,
        SystemDataMapperService: services.SystemDataMapperService,
        registerShouterButton: (id, config) => MarketShouterApp.registerButton(id, config)
    };

    // 4. Expose them directly on the root API container for backward compatibility
    //game.sr5marketplace.system = game.sr5marketplace.api.system; // Should not be done as this is under the sr5 namespace!
    game.sr5marketplace.itemData = game.sr5marketplace.api.itemData;
    game.sr5marketplace.PurchaseService = game.sr5marketplace.api.PurchaseService;
    game.sr5marketplace.BasketService = game.sr5marketplace.api.BasketService;
    game.sr5marketplace.systemDataModel = systemDataModel;
    game.sr5marketplace.SystemDataModel = SystemDataModel;
    //game.sr5marketplace.AppDialogBuilder = game.sr5marketplace.api.AppDialogBuilder;
    game.sr5marketplace.inGameMarketplace = game.sr5marketplace.api.inGameMarketplace;
    game.sr5marketplace.SR5CreateActorApp = game.sr5marketplace.api.SR5CreateActorApp;
    //game.sr5marketplace.itemBuilder = game.sr5marketplace.api.itemBuilder;

    // Register custom tests during setup after system has initialized its globals
    Hooks.once("setup", async () => {
        injectThemeChoices();
        const { registerTests } = await import('../utils/tests.mjs');
        registerTests();
        registerMarketplaceTour();
    });
});

export function registerMarketplaceEquipmentSheet() {
    try {
        const EquipmentSheetClass = getMarketplaceEquipmentSheetClass(true);
        if (!EquipmentSheetClass) {
            console.warn("SR5 Marketplace | System SR5ItemSheet class not found yet. Skipping MarketplaceEquipmentSheet registration.");
            return;
        }
        foundry.documents.collections.Items.registerSheet("sr5-marketplace", EquipmentSheetClass, {
            types: ["equipment"],
            makeDefault: true,
            label: "SR5Marketplace.EquipmentSheet"
        });
        const parentName = Object.getPrototypeOf(EquipmentSheetClass).name;
        console.log(`SR5 Marketplace | Successfully registered MarketplaceEquipmentSheet extending system class "${parentName}".`);
    } catch (err) {
        console.error("SR5 Marketplace | Failed to register MarketplaceEquipmentSheet:", err);
    }
}

/**
 * A hook that runs when the game is fully ready and all data is loaded.
 */
Hooks.on("ready", async () => {
    console.log("SR5 Marketplace | Module is ready - Registering MarketplaceEquipmentSheet extending SR5ItemSheet...");
    registerMarketplaceEquipmentSheet();
    injectThemeChoices();
    services.ThemeService.syncCustomInterfaceThemes();
    MarketplaceSettingsService.updateCompendiumSettingChoices();

    try {
        await game.sr5marketplace.api.system.init();
        console.log("SR5 Marketplace | System API bridge successfully initialized.");
    } catch (err) {
        console.error("SR5 Marketplace | Failed to initialize System API bridge:", err);
    }

    // Initialize MarketShouter bar immediately on ready so UI does not wait on compendium indexing
    MarketShouterApp.initialize();

    game.sr5marketplace.api.itemData.buildIndex().then(() => {
        console.log("SR5 Marketplace | Item index successfully cached in memory.");
        Hooks.callAll("sr5marketplaceReady", game.sr5marketplace.api);
    });
    if (game.user.isGM) {
        // Automatically run shop actor legacy skills migration
        //migrateShopSkills();
    }

    // Register socket listener
    game.socket.on("module.sr5-marketplace", async (data) => {
        if (game.user.isGM) {
            // Only the primary active GM should handle the socket event to prevent duplicate operations when multiple GMs are online
            const activeGM = game.users.activeGM;
            if (activeGM && game.user.id !== activeGM.id) return;
            if (data.type === "run_availability_test") {
                await handleGMRunAvailabilityTest(data);
            } else if (data.type === "continue_extended_test") {
                await handleGMContinueExtendedTest(data);
            } else if (data.type === "run_build_test") {
                await handleGMRunBuildTest(data);
            } else if (data.type === "continue_build_test") {
                await handleGMContinueBuildTest(data);
            } else if (data.type === "update_setting") {
                await game.settings.set("sr5-marketplace", data.key, data.value);
                game.socket.emit("module.sr5-marketplace", { type: "setting_updated", key: data.key, value: data.value });
                for (const app of foundry.applications.instances.values()) {
                    if (app.constructor.name === "inGameMarketplace" || app.constructor.name === "ItemBuilderApp" || app.constructor.name === "BuildTestApp") {
                        app.render();
                    }
                }
            } else if (data.action === "create_actor") {
                const actorData = foundry.utils.deepClone(data.actorData);
                actorData.ownership = actorData.ownership || {};
                actorData.ownership[data.userId] = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
                const targetPackCollection = data.targetPack || MarketplaceSettingsService.getCustomVehicleCompendium();
                const pack = (targetPackCollection && targetPackCollection !== "world") ? game.packs.get(targetPackCollection) : null;
                if (pack?.locked) {
                    try {
                        await pack.configure({ locked: false });
                    } catch (err) {
                        console.warn("SR5 Marketplace | GM failed to unlock compendium:", err);
                    }
                }
                let newActor = null;
                if (pack && !pack.locked) {
                    newActor = await Actor.create(actorData, { pack: pack.collection });
                } else {
                    newActor = await Actor.create(actorData);
                }
                if (newActor) {
                    console.log(`SR5 Marketplace | GM created actor: ${newActor.name} for user ${data.userId}`);
                    game.sr5marketplace?.api?.itemData?.invalidateCache();
                }
            } else if (data.action === "update_actor_field") {
                const actor = await fromUuid(data.actorUuid);
                if (actor) {
                    await actor.update(data.updateData);
                    console.log(`SR5 Marketplace | GM updated actor field for: ${actor.name}`);
                }
            } else if (data.action === "install_modification") {
                const vehicleDoc = await fromUuid(data.vehicleUuid);
                const vehicle = vehicleDoc instanceof Actor ? vehicleDoc : vehicleDoc?.actor || null;
                const workshopDoc = data.workshopActorUuid ? await fromUuid(data.workshopActorUuid) : null;
                const workshopActor = workshopDoc instanceof Actor ? workshopDoc : workshopDoc?.actor || null;
                const purchasingDoc = data.purchasingActorUuid ? await fromUuid(data.purchasingActorUuid) : null;
                const purchasingActor = purchasingDoc instanceof Actor ? purchasingDoc : purchasingDoc?.actor || null;

                if (vehicle) {
                    const success = await factoryFlow.installModification(vehicle, workshopActor, purchasingActor, data.vMod);
                    if (success) {
                        game.socket.emit("module.sr5-marketplace", {
                            action: "install_modification_complete",
                            vehicleUuid: vehicle.uuid,
                            virtualId: data.vMod.id,
                            userId: data.userId
                        });
                    }
                }
            } else if (data.action === "install_modification_complete") {
                if (game.user.id === data.userId) {
                    const builderApp = foundry.applications.instances.get("itemBuilder");
                    if (builderApp && builderApp.rendered) {
                        await builderApp.handleInstallComplete(data.vehicleUuid, data.virtualId);
                    }
                }
            }
        }
        if (data.type === "request_resolved" || data.type === "new_request" || data.type === "setting_updated") {
            for (const app of foundry.applications.instances.values()) {
                if (app.constructor.name === "inGameMarketplace" || app.constructor.name === "ItemBuilderApp" || app.constructor.name === "BuildTestApp") {
                    app.render();
                }
            }
        }
    });
});

/**
 * A hook that runs when a user's data is updated.
 * We use this to detect changes to a player's basket and update the GM's UI.
 */
Hooks.on("updateUser", (user, changes) => {

    // Refresh the MarketShouter badge when user baskets or approval requests update
    if (MarketShouterApp.hasBasketFlagChange(changes)) {
        if (MarketShouterApp.shouldRefreshForUserUpdate(user, changes)) {
            const shouter = foundry.applications.instances.get("marketshouter");
            shouter?.scheduleRefresh();
        }

        // Reactively sync basket associations for the user whose basket changed
        if (user.id === game.user.id) {
            AppTestFlagService.syncBasketAssociations(user);
        }
    }

    // Reactively refresh ItemBuilderApp when the user's test flags change
    if (user.id === game.user.id && foundry.utils.hasProperty(changes, "flags.sr5-marketplace.appTestState")) {
        const builderApp = foundry.applications.instances.get("itemBuilder");
        if (builderApp && builderApp.rendered) {
            builderApp.render();
        }
    }
});


/**
 * A hook that runs when the canvas is ready.
 * We use this to add a global listener for double-clicking on Shop Actor tokens.
 */
Hooks.on("canvasReady", () => {
    // A flag to prevent attaching the listener multiple times.
    if (canvas.marketplaceListenerAttached) return;

    // Listen for the browser's native 'dblclick' event on the main canvas element.
    canvas.app.view.addEventListener('dblclick', event => {
        // We only care about interactions when the token select tool is active.
        if (game.activeTool !== "select") return;

        // Get the token currently under the user's mouse cursor.
        const hoveredToken = canvas.tokens.hover;

        // If there is a hovered token and its actor is a shop, we take over.
        if (hoveredToken?.actor?.type === "sr5-marketplace.shop") {
            // Stop the event from propagating to prevent Foundry's default behavior.
            event.preventDefault();
            event.stopPropagation();

            console.log(`Marketplace | Intercepted double-click on Shop Actor: ${hoveredToken.name}`);

            if (hoveredToken.actor.system.shop?.isFactory) {
                new ItemBuilderApp({ workshopActorUuid: hoveredToken.actor.uuid, initialTab: "workshop" }).render(true);
            } else {
                // Open the marketplace application, passing the shop's UUID as an option.
                new inGameMarketplace({ shopActorUuid: hoveredToken.actor.uuid }).render(true);
            }
        }
    });

    // Set the flag so this hook only runs once per canvas session.
    canvas.marketplaceListenerAttached = true;
    console.log("Marketplace | Double-click listener for shops is now active.");
});

/**
 * Reactively refresh the MarketShouter widget when the active token selection changes on the canvas.
 */
Hooks.on("controlToken", (token, controlled) => {
    const shouter = foundry.applications.instances.get("marketshouter");
    shouter?.scheduleRefresh();
});

/**
 * Reactively refresh the MarketShouter widget when a token moves into/out of a shop region.
 */
Hooks.on("updateToken", (token, changes) => {
    if (MarketShouterApp.shouldRefreshForTokenUpdate(token, changes)) {
        const shouter = foundry.applications.instances.get("marketshouter");
        shouter?.scheduleRefresh();
    }
});

/**
 * Reactively refresh the MarketShouter widget when the canvas is ready (e.g., scene switch).
 */
Hooks.on("canvasReady", () => {
    const shouter = foundry.applications.instances.get("marketshouter");
    shouter?.scheduleRefresh();
});

/**
 * Reactively refresh the MarketShouter widget when a shop or controlled token is created or deleted.
 */
for (const tokenHook of ["createToken", "deleteToken"]) {
    Hooks.on(tokenHook, (tokenDoc) => {
        if (MarketShouterApp.shouldRefreshForTokenLifecycle(tokenDoc)) {
            const shouter = foundry.applications.instances.get("marketshouter");
            shouter?.scheduleRefresh();
        }
    });
}

/**
 * Reactively refresh the MarketShouter widget when shop-linked scene regions are created, moved/resized, or deleted.
 */
for (const regionHook of ["createRegion", "deleteRegion"]) {
    Hooks.on(regionHook, (regionDoc) => {
        if (MarketShouterApp.shouldRefreshForRegionLifecycle(regionDoc)) {
            const shouter = foundry.applications.instances.get("marketshouter");
            shouter?.scheduleRefresh();
        }
    });
}

Hooks.on("updateRegion", (regionDoc, changes) => {
    if (MarketShouterApp.shouldRefreshForRegionUpdate(regionDoc, changes)) {
        const shouter = foundry.applications.instances.get("marketshouter");
        shouter?.scheduleRefresh();
    }
});

/**
 * Reactively refresh the MarketShouter widget when the sidebar is collapsed or expanded.
 */
const refreshMarketShouterPosition = () => {
    const shouter = foundry.applications.instances.get("marketshouter");
    if (!shouter) return;
    if (typeof shouter.schedulePositionUpdate === "function") {
        shouter.schedulePositionUpdate();
    } else if (typeof shouter.updatePosition === "function") {
        shouter.updatePosition();
    }
};

Hooks.on("collapseSidebar", () => {
    const shouter = foundry.applications.instances.get("marketshouter");
    if (!shouter) return;
    if (typeof shouter.schedulePositionUpdate === "function" || typeof shouter.updatePosition === "function") {
        refreshMarketShouterPosition();
    } else {
        shouter.render();
    }
});

/**
 * Reactively adjust MarketShouter z-index when Marketplace or ItemBuilder windows open or close.
 */
const isTrackedMarketplaceWindow = (app) =>
    Boolean(
        app
        && app.id !== "marketshouter"
        && (app.id === "inGameMarketplace" || app.id === "itemBuilder" || app.element?.classList?.contains("sr5-marketplace"))
    );

const trackMarketplaceWindowHooks = (renderHook, closeHook, fallbackId) => {
    Hooks.on(renderHook, (app) => {
        if (fallbackId === null && !isTrackedMarketplaceWindow(app)) return;
        const shouter = foundry.applications.instances.get("marketshouter");
        if (app?.element) shouter?.observeWindowElement?.(app.id || fallbackId, app.element);
        if (shouter?.rendered) refreshMarketShouterPosition();
    });
    Hooks.on(closeHook, (app) => {
        if (fallbackId === null && !isTrackedMarketplaceWindow(app)) return;
        const shouter = foundry.applications.instances.get("marketshouter");
        shouter?.unobserveWindowElement?.(app?.id || fallbackId);
        if (shouter?.rendered) refreshMarketShouterPosition();
    });
};

trackMarketplaceWindowHooks("renderInGameMarketplace", "closeInGameMarketplace", "inGameMarketplace");
trackMarketplaceWindowHooks("renderItemBuilderApp", "closeItemBuilderApp", "itemBuilder");
trackMarketplaceWindowHooks("renderApplicationV2", "closeApplicationV2", null);

// --- Seed default skills on new Shop Actor creation ---
async function seedDefaultSkills(actor) {
    const SYSTEM_ID = 'shadowrun5e';
    const pack = game.packs.find(p =>
        p.metadata.system === SYSTEM_ID && p.metadata.name === 'sr5e-skills'
    ) || game.packs.find(p => p.metadata.name === 'sr5e-skills');

    if (!pack) {
        console.warn("SR5 Marketplace | Skills compendium ('sr5e-skills') not found. Fallback seeding generic active skills.");
        const defaultSkillKeys = ["negotiation", "instruction", "etiquette", "intimidation", "leadership", "con", "impersonation", "performance"];
        const itemsToCreate = defaultSkillKeys.map(key => {
            const label = key.charAt(0).toUpperCase() + key.slice(1);
            return {
                name: label,
                type: 'skill',
                system: {
                    type: 'skill',
                    skill: {
                        category: 'active',
                        attribute: 'charisma',
                        rating: 0,
                        value: 0
                    }
                }
            };
        });
        await actor.createEmbeddedDocuments('Item', itemsToCreate);
        return;
    }

    try {
        const compendiumSkills = await pack.getDocuments();
        console.log(`SR5 Marketplace | Seeding ${compendiumSkills.length} skills from compendium onto new Shop Actor "${actor.name}"...`);

        const itemsToCreate = compendiumSkills.map(item => {
            const itemData = item.toObject();
            if (itemData.system) {
                if (!itemData.system.skill) itemData.system.skill = {};
                itemData.system.skill.rating = 0;
                itemData.system.skill.value = 0;
                itemData.system.rating = { value: 0 };
                itemData.system.value = 0;
            }
            return itemData;
        });

        if (itemsToCreate.length > 0) {
            await actor.createEmbeddedDocuments('Item', itemsToCreate);
            console.log(`SR5 Marketplace | Successfully seeded ${itemsToCreate.length} skills onto new Shop Actor "${actor.name}".`);
        }
    } catch (err) {
        console.error("SR5 Marketplace | Failed to seed skills from compendium:", err);
    }
}

Hooks.on("createActor", async (actor, options, userId) => {
    if (actor.type === "vehicle") {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
    }
    if (game.user.id !== userId) return;
    if (actor.type !== "sr5-marketplace.shop") return;
    await seedDefaultSkills(actor);
});

Hooks.on("deleteActor", async (actor, options, userId) => {
    if (actor.type === "vehicle") {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
    }
});

function getShopsForEmployee(actor) {
    if (!game.actors) return [];
    return game.actors.filter(a => a.type === "sr5-marketplace.shop" && a.system.shop?.servingEmployee === actor.uuid);
}

function getShopsForAnyEmployee(actor) {
    if (!game.actors) return [];
    return game.actors.filter(a => a.type === "sr5-marketplace.shop" && (a.system.shop?.employees?.includes(actor.uuid) || a.system.shop?.servingEmployee === actor.uuid));
}

Hooks.on("updateActor", async (actor, changes, options, userId) => {
    // Re-render ItemBuilderApp for any client if the active vehicle is updated
    const builderApp = foundry.applications.instances.get("itemBuilder");
    if (builderApp && builderApp.rendered) {
        const selectedUuid = builderApp.selectedVehicleActorUuid;
        if (selectedUuid && (actor.uuid === selectedUuid || actor.id === selectedUuid.split(".").pop())) {
            builderApp.render();
        }
    }

    if (actor.type === "vehicle") {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
    }

    if (game.user.id !== userId) return;

    // If the Shop Actor itself is updated and its employees/serving employee changed, sync their devices to host
    if (actor.type === "sr5-marketplace.shop") {
        if (foundry.utils.hasProperty(changes, "system.shop.servingEmployee") || foundry.utils.hasProperty(changes, "system.shop.employees")) {
            console.log(`SR5 Marketplace | Shop employees changed on "${actor.name}". Syncing devices to Host.`);
            await actor.syncEmployeeDevicesToHost();
        }
        return;
    }

    const shops = getShopsForEmployee(actor);
    if (shops.length > 0) {
        // 1. Sync attributes
        if (foundry.utils.hasProperty(changes, "system.attributes")) {
            for (const shop of shops) {
                const updateData = {};
                let hasChanges = false;
                for (const attrKey of ["body", "agility", "reaction", "strength", "willpower", "logic", "intuition", "charisma", "magic", "resonance", "essence", "edge"]) {
                    const newVal = actor.system.attributes[attrKey]?.base ?? actor.system.attributes[attrKey]?.value ?? 0;
                    const currentVal = shop.system.attributes[attrKey]?.base ?? shop.system.attributes[attrKey]?.value ?? 0;
                    if (newVal !== currentVal) {
                        updateData[`system.attributes.${attrKey}.base`] = newVal;
                        updateData[`system.attributes.${attrKey}.value`] = newVal;
                        hasChanges = true;
                    }
                }
                if (hasChanges) {
                    console.log(`SR5 Marketplace | Automatically syncing serving employee "${actor.name}" attributes to Shop Actor "${shop.name}"`);
                    await shop.update(updateData);
                }
            }
        }

        // 2. Sync legacy skills
        if (foundry.utils.hasProperty(changes, "system.skills")) {
            for (const shop of shops) {
                console.log(`SR5 Marketplace | Automatically syncing serving employee "${actor.name}" legacy skills to Shop Actor "${shop.name}"`);
                await shop.update({
                    "system.skills": foundry.utils.duplicate(actor.system.skills || {})
                });
            }
        }
    }

    // Sync devices to host if employee device equipped/unequipped state is updated via attributes/etc.
    if (foundry.utils.hasProperty(changes, "system.technology.equipped") || foundry.utils.hasProperty(changes, "system.equipped")) {
        const anyShops = getShopsForAnyEmployee(actor);
        for (const shop of anyShops) {
            console.log(`SR5 Marketplace | Employee "${actor.name}" device equipped state updated. Syncing to Host on Shop "${shop.name}"`);
            await shop.syncEmployeeDevicesToHost();
        }
    }
});

Hooks.on("createItem", async (item, options, userId) => {
    // Re-render ItemBuilderApp for any client if an item is created/added on the active vehicle
    const builderApp = foundry.applications.instances.get("itemBuilder");
    if (builderApp && builderApp.rendered && item.parent) {
        const selectedUuid = builderApp.selectedVehicleActorUuid;
        if (selectedUuid && (item.parent.uuid === selectedUuid || item.parent.id === selectedUuid.split(".").pop())) {
            builderApp.render();
        }
    }

    const buildTestApp = foundry.applications.instances.get("build-test-dialog-app");
    if (buildTestApp && buildTestApp.rendered && item.parent) {
        buildTestApp.render();
    }

    if (game.user.id !== userId) return;
    if (!item.parent) {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
        return;
    }

    const actor = item.parent;
    if (actor.type === "sr5-marketplace.shop" && item.type === "host") {
        console.log(`SR5 Marketplace | Host item "${item.name}" created/dropped on Shop Actor "${actor.name}". Syncing employee devices after delay.`);
        setTimeout(() => {
            if (actor && !actor.destroyed) {
                actor.syncEmployeeDevicesToHost();
            }
        }, 100);
        return;
    }

    if (item.type === "skill") {
        const shops = getShopsForEmployee(actor);
        for (const shop of shops) {
            const alreadyExists = shop.items.some(i => i.type === "skill" && i.name === item.name);
            if (!alreadyExists) {
                console.log(`SR5 Marketplace | Skill item created on serving employee "${actor.name}". Syncing skill "${item.name}" to Shop "${shop.name}"`);
                const itemObj = item.toObject();
                delete itemObj._id;
                await shop.createEmbeddedDocuments("Item", [itemObj]);
            }
        }
    } else if (item.type === "device") {
        const anyShops = getShopsForAnyEmployee(actor);
        for (const shop of anyShops) {
            console.log(`SR5 Marketplace | Device item created on employee "${actor.name}". Syncing devices to Host on Shop "${shop.name}"`);
            await shop.syncEmployeeDevicesToHost();
        }
    }
});

Hooks.on("updateItem", async (item, changes, options, userId) => {
    // Re-render ItemBuilderApp for any client if an item is updated on the active vehicle
    const builderApp = foundry.applications.instances.get("itemBuilder");
    if (builderApp && builderApp.rendered && item.parent) {
        const selectedUuid = builderApp.selectedVehicleActorUuid;
        if (selectedUuid && (item.parent.uuid === selectedUuid || item.parent.id === selectedUuid.split(".").pop())) {
            builderApp.render();
        }
    }

    const buildTestApp = foundry.applications.instances.get("build-test-dialog-app");
    if (buildTestApp && buildTestApp.rendered && item.parent) {
        buildTestApp.render();
    }

    if (game.user.id !== userId) return;
    if (!item.parent) {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
        return;
    }

    const actor = item.parent;
    if (actor.type === "sr5-marketplace.shop" && item.type === "host") {
        console.log(`SR5 Marketplace | Host item "${item.name}" updated on Shop Actor "${actor.name}". Syncing employee devices after delay.`);
        setTimeout(() => {
            if (actor && !actor.destroyed) {
                actor.syncEmployeeDevicesToHost();
            }
        }, 100);
        return;
    }

    if (item.type === "skill") {
        const shops = getShopsForEmployee(actor);
        for (const shop of shops) {
            const shopSkill = shop.items.find(i => i.type === "skill" && i.name === item.name);
            if (shopSkill) {
                console.log(`SR5 Marketplace | Skill item updated on serving employee "${actor.name}". Syncing skill "${item.name}" to Shop "${shop.name}"`);
                const itemChanges = foundry.utils.duplicate(changes);
                itemChanges._id = shopSkill.id;
                await shop.updateEmbeddedDocuments("Item", [itemChanges]);
            }
        }
    } else if (item.type === "device") {
        const anyShops = getShopsForAnyEmployee(actor);
        for (const shop of anyShops) {
            console.log(`SR5 Marketplace | Device item "${item.name}" updated on employee "${actor.name}". Syncing devices to Host on Shop "${shop.name}"`);
            await shop.syncEmployeeDevicesToHost();
        }
    }
});

Hooks.on("deleteItem", async (item, options, userId) => {
    // Re-render ItemBuilderApp for any client if an item is deleted from the active vehicle
    const builderApp = foundry.applications.instances.get("itemBuilder");
    if (builderApp && builderApp.rendered && item.parent) {
        const selectedUuid = builderApp.selectedVehicleActorUuid;
        if (selectedUuid && (item.parent.uuid === selectedUuid || item.parent.id === selectedUuid.split(".").pop())) {
            builderApp.render();
        }
    }

    const buildTestApp = foundry.applications.instances.get("build-test-dialog-app");
    if (buildTestApp && buildTestApp.rendered && item.parent) {
        buildTestApp.render();
    }

    if (game.user.id !== userId) return;
    if (!item.parent) {
        game.sr5marketplace?.api?.itemData?.invalidateCache();
        const marketApp = foundry.applications.instances.get("inGameMarketplace");
        if (marketApp && marketApp.rendered) {
            marketApp.render();
        }
        return;
    }

    const actor = item.parent;
    if (item.type === "skill") {
        const shops = getShopsForEmployee(actor);
        for (const shop of shops) {
            const shopSkill = shop.items.find(i => i.type === "skill" && i.name === item.name);
            if (shopSkill) {
                console.log(`SR5 Marketplace | Skill item deleted on serving employee "${actor.name}". Deleting skill "${item.name}" from Shop "${shop.name}"`);
                await shop.deleteEmbeddedDocuments("Item", [shopSkill.id]);
            }
        }
    } else if (item.type === "device") {
        const anyShops = getShopsForAnyEmployee(actor);
        for (const shop of anyShops) {
            console.log(`SR5 Marketplace | Device item "${item.name}" deleted on employee "${actor.name}". Syncing devices to Host on Shop "${shop.name}"`);
            await shop.syncEmployeeDevicesToHost();
        }
    }
});

async function handleGMRunAvailabilityTest({ userId, dialogId, actorUuid, data }) {
    try {
        const doc = await fromUuid(actorUuid);
        const actor = doc instanceof Actor ? doc : doc?.actor || null;
        if (!actor) return;

        const options = { showDialog: false, showMessage: false };
        const test = new game.shadowrun5e.tests.AvailabilityTest(data, { actor }, options);
        await test.execute();

        const rule = game.settings.get("sr5-marketplace", "availabilityTestRule");
        let finalStatus;

        if (rule === 'extended') {
            finalStatus = test.success ? 'resolved' : 'extended-inprogress';
        } else if (rule === 'opposed' || rule === 'raw') {
            finalStatus = 'result';
        } else {
            finalStatus = 'resolved';
        }

        const resultForFlag = test.data;

        await AppTestFlagService.updateTest(dialogId, {
            result: resultForFlag,
            rolls: test.rolls,
            status: finalStatus,
            type: "AvailabilityTest",
            rollCount: 1
        }, userId);

        game.socket.emit("module.sr5-marketplace", { type: "request_resolved", userId });

        // Refresh GM's apps
        for (const app of foundry.applications.instances.values()) {
            if (app.constructor.name === "inGameMarketplace") {
                app.render();
            }
        }
    } catch (e) {
        console.error("SR5 Marketplace | GM failed to execute availability test:", e);
    }
}

async function handleGMContinueExtendedTest({ userId, dialogId, actorUuid, rollCount, newAppliedModifiers }) {
    try {
        const doc = await fromUuid(actorUuid);
        const actor = doc instanceof Actor ? doc : doc?.actor || null;
        if (!actor) return;

        const testStates = await AppTestFlagService.readState(userId);
        const activeTestState = testStates[dialogId];
        if (!activeTestState) return;

        const data = {
            action: {
                skill: activeTestState.skill,
                attribute: activeTestState.attribute,
                modifiers: newAppliedModifiers,
                connectionUuid: activeTestState.connectionUuid,
                availabilityStr: activeTestState.availabilityStr,
                dialogId: dialogId
            }
        };

        const options = { showDialog: false, showMessage: false };
        const test = new game.shadowrun5e.tests.AvailabilityTest(data, { actor }, options);
        await test.execute();

        const previousHits = activeTestState.result.values.extendedHits.value;
        test.data.values.extendedHits.value += previousHits;
        if (test.data.values.extendedHits.mod) {
            test.data.values.extendedHits.mod.push({ name: "Previous Hits", value: previousHits });
        }
        if (test.data.values.extendedHits.changes) {
            test.data.values.extendedHits.changes.push({
                name: "Previous Hits",
                value: previousHits,
                type: "add",
                mode: typeof CONST !== 'undefined' ? (CONST.ACTIVE_EFFECT_CHANGE_TYPES?.ADD || CONST.ACTIVE_EFFECT_MODES?.ADD || 2) : 2,
                priority: 0,
                enabled: true
            });
        }

        let finalStatus = 'extended-inprogress';
        if (test.data.values.extendedHits.value >= test.data.threshold.value || test.pool.value <= 0) {
            finalStatus = 'resolved';
        }

        await AppTestFlagService.updateTest(dialogId, {
            result: test.data,
            rolls: test.rolls,
            status: finalStatus,
            rollCount: rollCount,
            appliedModifiers: newAppliedModifiers
        }, userId);

        game.socket.emit("module.sr5-marketplace", { type: "request_resolved", userId });

        // Refresh GM's apps
        for (const app of foundry.applications.instances.values()) {
            if (app.constructor.name === "inGameMarketplace") {
                app.render();
            }
        }
    } catch (e) {
        console.error("SR5 Marketplace | GM failed to continue extended test:", e);
    }
}

async function handleGMRunBuildTest({ userId, dialogId, actorUuid, data }) {
    try {
        const doc = await fromUuid(actorUuid);
        const actor = doc instanceof Actor ? doc : doc?.actor || null;
        if (!actor) return;

        const testStates = await AppTestFlagService.readState(userId);
        const activeTestState = testStates[dialogId];

        const vehicleDoc = activeTestState?.vehicleUuid ? await fromUuid(activeTestState.vehicleUuid) : null;
        const vehicle = vehicleDoc instanceof Actor ? vehicleDoc : vehicleDoc?.actor || null;
        const workshopDoc = activeTestState?.workshopUuid ? await fromUuid(activeTestState.workshopUuid) : null;
        const workshop = workshopDoc instanceof Actor ? workshopDoc : workshopDoc?.actor || null;

        if (activeTestState) {
            data.isRepair = activeTestState.isRepair ?? false;
            data.isWorkshopMod = activeTestState.isWorkshopMod ?? false;
            data.installSource = activeTestState.installSource ?? null;
            data.installSourceId = activeTestState.installSourceId ?? null;
            data.userId = userId;
        }

        const options = {
            showDialog: false,
            showMessage: false,
            buildData: activeTestState?.buildData,
            threshold: activeTestState?.threshold,
            vehicle: vehicle,
            workshop: workshop,
            rollCount: 1,
            isWorkshopMod: activeTestState?.isWorkshopMod ?? false,
            isRepair: activeTestState?.isRepair ?? false
        };
        const test = new game.shadowrun5e.tests.BuildTest(data, { actor }, options);
        await test.execute();

        let finalStatus = 'extended-inprogress';
        const targetThreshold = activeTestState?.threshold ?? test.data.threshold?.value ?? 12;
        if (test.success || test.data.values.extendedHits.value >= targetThreshold || test.pool.value <= 0) {
            finalStatus = 'resolved';
        }
        console.log("Marketplace Builder | GM Run Build Test Threshold check:", {
            extendedHits: test.data.values.extendedHits?.value,
            targetThreshold: targetThreshold,
            poolValue: test.pool.value,
            isSuccess: test.success,
            isHitsMet: test.data.values.extendedHits?.value >= targetThreshold,
            isPoolExhausted: test.pool.value <= 0,
            finalStatus: finalStatus
        });

        // Check if crit glitched on last roll
        const roll = test.rolls[test.rolls.length - 1];
        const dice = roll?.terms?.[0]?.results || roll?.dice?.[0]?.results || [];
        const hits = dice.filter(d => (d?.result ?? 0) >= 5).length;
        const ones = dice.filter(d => (d?.result ?? 0) === 1).length;
        const pool = dice.length;
        const isGlitch = ones > pool / 2;
        const isCritGlitch = isGlitch && hits === 0;

        if (isCritGlitch) {
            finalStatus = 'resolved';
        }

        await AppTestFlagService.updateTest(dialogId, {
            result: test.data,
            rolls: test.rolls,
            status: finalStatus,
            type: "BuildTest",
            rollCount: 1
        }, userId);

        game.socket.emit("module.sr5-marketplace", { type: "request_resolved", userId });

        // Refresh apps
        for (const app of foundry.applications.instances.values()) {
            if (app.constructor.name === "inGameMarketplace" || app.constructor.name === "ItemBuilderApp") {
                app.render();
            }
        }
    } catch (e) {
        console.error("SR5 Marketplace | GM failed to execute build test:", e);
    }
}

async function handleGMContinueBuildTest({ userId, dialogId, actorUuid, rollCount, newAppliedModifiers }) {
    try {
        const doc = await fromUuid(actorUuid);
        const actor = doc instanceof Actor ? doc : doc?.actor || null;
        if (!actor) return;

        const testStates = await AppTestFlagService.readState(userId);
        const activeTestState = testStates[dialogId];
        if (!activeTestState) return;

        const data = {
            isRepair: activeTestState.isRepair ?? false,
            isWorkshopMod: activeTestState.isWorkshopMod ?? false,
            installSource: activeTestState.installSource ?? null,
            installSourceId: activeTestState.installSourceId ?? null,
            userId: userId,
            action: {
                skill: activeTestState.skill,
                attribute: activeTestState.attribute,
                modifiers: newAppliedModifiers || activeTestState.appliedModifiers,
                workingConditions: activeTestState.workingConditions,
                toolsParts: activeTestState.toolsParts,
                plansInstructions: activeTestState.plansInstructions,
                logicMemoryPenaltyChecked: activeTestState.logicMemoryPenaltyChecked,
                threshold: activeTestState.threshold,
                buildData: activeTestState.buildData,
                dialogId: dialogId
            }
        };

        const previousHits = activeTestState.result.values.extendedHits.value;
        const vehicleDoc = activeTestState.vehicleUuid ? await fromUuid(activeTestState.vehicleUuid) : null;
        const vehicle = vehicleDoc instanceof Actor ? vehicleDoc : vehicleDoc?.actor || null;
        const workshopDoc = activeTestState.workshopUuid ? await fromUuid(activeTestState.workshopUuid) : null;
        const workshop = workshopDoc instanceof Actor ? workshopDoc : workshopDoc?.actor || null;

        const options = {
            showDialog: false,
            showMessage: false,
            buildData: activeTestState.buildData,
            threshold: activeTestState.threshold,
            vehicle: vehicle,
            workshop: workshop,
            rollCount: rollCount,
            isWorkshopMod: activeTestState?.isWorkshopMod ?? false,
            isRepair: activeTestState?.isRepair ?? false
        };
        const test = new game.shadowrun5e.tests.BuildTest(data, { actor }, options);
        await test.execute();

        test.data.values.extendedHits.value += previousHits;
        if (test.data.values.extendedHits.mod) {
            test.data.values.extendedHits.mod.push({ name: "Previous Hits", value: previousHits });
        }
        if (test.data.values.extendedHits.changes) {
            test.data.values.extendedHits.changes.push({
                name: "Previous Hits",
                value: previousHits,
                type: "add",
                mode: typeof CONST !== 'undefined' ? (CONST.ACTIVE_EFFECT_CHANGE_TYPES?.ADD || CONST.ACTIVE_EFFECT_MODES?.ADD || 2) : 2,
                priority: 0,
                enabled: true
            });
        }

        let finalStatus = 'extended-inprogress';
        const targetThreshold = activeTestState?.threshold ?? test.data.threshold?.value ?? 12;
        if (test.success || test.data.values.extendedHits.value >= targetThreshold || test.pool.value <= 0) {
            finalStatus = 'resolved';
        }
        console.log("Marketplace Builder | GM Continue Build Test Threshold check:", {
            extendedHits: test.data.values.extendedHits?.value,
            targetThreshold: targetThreshold,
            poolValue: test.pool.value,
            isSuccess: test.success,
            isHitsMet: test.data.values.extendedHits?.value >= targetThreshold,
            isPoolExhausted: test.pool.value <= 0,
            finalStatus: finalStatus
        });

        // Check if crit glitched
        const roll = test.rolls[test.rolls.length - 1];
        const dice = roll?.terms?.[0]?.results || roll?.dice?.[0]?.results || [];
        const hits = dice.filter(d => (d?.result ?? 0) >= 5).length;
        const ones = dice.filter(d => (d?.result ?? 0) === 1).length;
        const pool = dice.length;
        const isGlitch = ones > pool / 2;
        const isCritGlitch = isGlitch && hits === 0;

        if (isCritGlitch) {
            finalStatus = 'resolved';
        }

        await AppTestFlagService.updateTest(dialogId, {
            result: test.data,
            rolls: test.rolls,
            status: finalStatus,
            rollCount: rollCount,
            appliedModifiers: newAppliedModifiers || activeTestState.appliedModifiers
        }, userId);

        game.socket.emit("module.sr5-marketplace", { type: "request_resolved", userId });

        // Refresh apps
        for (const app of foundry.applications.instances.values()) {
            if (app.constructor.name === "inGameMarketplace" || app.constructor.name === "ItemBuilderApp") {
                app.render();
            }
        }
    } catch (e) {
        console.error("SR5 Marketplace | GM failed to continue build test:", e);
    }
}

// Suppress public ChatMessage creation when smartphone widget routing is active
Hooks.on("preCreateChatMessage", (message, data, options, userId) => {
    try {
        const sendToSmartphone = game.settings.get("sr5-marketplace", "sendToSmartphone");
        if (sendToSmartphone) {
            const flags = message.flags || {};
            const isSmartphoneMsg = flags["smartphone-widget"]?.isSmartphoneMessage;
            if (isSmartphoneMsg) {
                const content = message.content || "";
                if (content.includes("order-confirmation") || content.includes("order-rejection") || content.includes("sr5-marketplace")) {
                    console.log("SR5 Marketplace | Suppressing ChatMessage for smartphone-widget message:", message.id || message._id);
                    return false;
                }
            }
        }
    } catch (e) {
        console.error("SR5 Marketplace | Error in preCreateChatMessage hook:", e);
    }
});

// Remove sr5-marketplace.basket option if rendered in an Item creation dialog
Hooks.on("renderDialog", (app, html, data) => {
    const htmlElem = html instanceof HTMLElement ? html : html[0];
    if (!htmlElem) return;
    const basketOption = htmlElem.querySelector('select[name="type"] option[value="sr5-marketplace.basket"]');
    if (basketOption) {
        basketOption.remove();
    }
});