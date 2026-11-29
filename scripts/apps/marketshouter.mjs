/**
 * @services Holds all services in a folder namespaced imported.
 * @example services.basketService
 */
import * as services from "../services/_module.mjs";
import { inGameMarketplace } from "./inGameMarketplace.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class MarketShouterApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static REFRESH_DEBOUNCE_MS = 60;

    constructor(options = {}) {
        super(options);
        this.basketService = new services.BasketService();
        this.searchQuery = "";
        this.matchedItems = [];
        this.currentShopActorUuid = null;
        this.searchableItems = null;
        this._sidebarObserver = null;
        this._bottomLeftObserver = null;
        this._refreshTimer = null;
        this._refreshForce = false;
        this._lastRenderedStateKey = null;
        this._lastRenderedState = null;
        this._onWindowResize = () => this.updatePosition();
    }

    /** @override */
    static get DEFAULT_OPTIONS() {
        return foundry.utils.mergeObject(super.DEFAULT_OPTIONS, {
            id: "marketshouter",
            classes: ["marketshouter-app", "sr5-marketplace", "window-app"],
            window: {
                frame: false,
                resizable: false
            },
            position: {
                top: 0,
                left: 0,
                width: "100%",
                height: "auto"
            }
        }, { inplace: false });
    }

    /** @override */
    static PARTS = {
        main: {
            template: "modules/sr5-marketplace/templates/apps/marketshouter/marketshouter.html"
        }
    };

    _detectShopActorUuid() {
        if (canvas.ready && canvas.tokens?.controlled[0]) {
            const controlledToken = canvas.tokens.controlled[0];
            const tokenDoc = controlledToken.document || controlledToken;
            const shopRegion = canvas.scene?.regions?.find(r => {
                const shopUuid = r.flags?.["sr5-marketplace"]?.shopActorUuid;
                if (!shopUuid) return false;
                return r.tokens?.has(tokenDoc);
            });
            if (shopRegion) {
                return shopRegion.flags["sr5-marketplace"].shopActorUuid;
            }
        }
        return null;
    }

    /**
     * Checks whether the active scene contains any shop-linked regions.
     * @returns {boolean}
     */
    static hasShopRegionsOnScene() {
        return Boolean(
            canvas?.ready
            && canvas.scene?.regions?.some(r => r.flags?.["sr5-marketplace"]?.shopActorUuid)
        );
    }

    /**
     * Returns true if the token document represents a Marketplace shop/factory actor.
     * @param {object} tokenDoc
     * @returns {boolean}
     */
    static isShopToken(tokenDoc) {
        return tokenDoc?.actor?.type === "sr5-marketplace.shop";
    }

    /**
     * Returns true if the given token document is currently controlled by this client.
     * @param {object} tokenDoc
     * @returns {boolean}
     */
    static isControlledToken(tokenDoc) {
        if (!tokenDoc?.id || !canvas?.tokens?.controlled?.length) return false;
        return canvas.tokens.controlled.some(t => (t.document || t)?.id === tokenDoc.id);
    }

    /**
     * Filters `updateToken` hook events to only position changes that can affect this client's MarketShouter.
     * @param {object} tokenDoc
     * @param {object} changes
     * @returns {boolean}
     */
    static shouldRefreshForTokenUpdate(tokenDoc, changes) {
        if (!changes || !("x" in changes || "y" in changes)) return false;
        if (!MarketShouterApp.hasShopRegionsOnScene()) return false;
        return MarketShouterApp.isShopToken(tokenDoc) || MarketShouterApp.isControlledToken(tokenDoc);
    }

    /**
     * Filters `createToken` / `deleteToken` hook events to shop tokens or locally controlled tokens.
     * @param {object} tokenDoc
     * @returns {boolean}
     */
    static shouldRefreshForTokenLifecycle(tokenDoc) {
        return MarketShouterApp.isShopToken(tokenDoc) || MarketShouterApp.isControlledToken(tokenDoc);
    }

    /**
     * Filters `updateUser` hook events to basket flag updates relevant to the current client.
     * @param {object} user
     * @param {object} changes
     * @returns {boolean}
     */
    static shouldRefreshForUserUpdate(user, changes) {
        if (!foundry.utils.hasProperty(changes, "flags.sr5-marketplace.basket")) return false;
        return Boolean(game.user?.isGM || user?.id === game.user?.id);
    }

    _computeShowItemBuilder(isGM) {
        if (isGM) return true;
        if (canvas?.ready && canvas.tokens?.placeables) {
            return canvas.tokens.placeables.some(t =>
                t.actor?.type === "sr5-marketplace.shop"
                && t.actor?.system?.shop?.isFactory
            );
        }
        return false;
    }

    _getVisibleCustomButtons() {
        return Array.from(MarketShouterApp.registeredButtons.values())
            .filter(btn => typeof btn.visible === "function" ? btn.visible() : (btn.visible !== false))
            .sort((a, b) => (a.order || 100) - (b.order || 100));
    }

    _computeVisibleState() {
        const shopActorUuid = this._detectShopActorUuid();
        let itemCount = 0;
        try {
            itemCount = this.basketService.getBasketItemCount();
        } catch (e) {
            console.error("Marketplace | Failed to fetch basket item count for MarketShouter:", e);
        }

        const isGM = Boolean(game.user?.isGM);
        const pendingCount = isGM
            ? (game.sr5marketplace?.api?.marketplace?.getPendingRequestCount?.() ?? 0)
            : 0;
        const showItemBuilder = this._computeShowItemBuilder(isGM);
        const visibleButtons = this._getVisibleCustomButtons();
        const customButtons = visibleButtons.map(btn => ({
            id: btn.id,
            title: btn.title ?? "",
            icon: btn.icon ?? "",
            html: btn.html ?? "",
            order: btn.order ?? 100
        }));
        const positionClass = game.settings.get("sr5-marketplace", "marketshouterPosition") || "top-right";

        return {
            shopActorUuid,
            itemCount,
            pendingCount,
            isGM,
            showItemBuilder,
            customButtons,
            positionClass,
            _rawCustomButtons: visibleButtons
        };
    }

    _serializeVisibleState(snapshot) {
        return JSON.stringify({
            shopActorUuid: snapshot.shopActorUuid,
            itemCount: snapshot.itemCount,
            pendingCount: snapshot.pendingCount,
            isGM: snapshot.isGM,
            showItemBuilder: snapshot.showItemBuilder,
            customButtons: snapshot.customButtons,
            positionClass: snapshot.positionClass
        });
    }

    /**
     * Coalesces rapid reactive triggers and only re-renders when visible MarketShouter state changes.
     * @param {object} [options={}]
     * @param {boolean} [options.force=false]
     * @param {number} [options.delayMs=MarketShouterApp.REFRESH_DEBOUNCE_MS]
     */
    scheduleRefresh({ force = false, delayMs = MarketShouterApp.REFRESH_DEBOUNCE_MS } = {}) {
        if (!this.rendered && !force) return;
        this._refreshForce = this._refreshForce || force;
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
        }
        this._refreshTimer = setTimeout(() => {
            this._flushRefresh();
        }, delayMs);
    }

    _flushRefresh() {
        this._refreshTimer = null;
        const force = this._refreshForce;
        this._refreshForce = false;
        if (!this.rendered && !force) return;

        const snapshot = this._computeVisibleState();
        const stateKey = this._serializeVisibleState(snapshot);
        if (!force && stateKey === this._lastRenderedStateKey) {
            return;
        }
        this.render({ force });
    }

    /** @override */
    async _prepareContext(options) {
        const snapshot = this._computeVisibleState();
        const {
            itemCount,
            shopActorUuid,
            isGM,
            pendingCount,
            showItemBuilder,
            positionClass,
            _rawCustomButtons: customButtons
        } = snapshot;

        // Detect shop actor context from selected token
        let shopActorImg = null;
        let shopActorName = null;
        const prevShopActorUuid = this.currentShopActorUuid;
        if (shopActorUuid) {
            try {
                const shopActor = await fromUuid(shopActorUuid);
                if (shopActor) {
                    shopActorImg = shopActor.img;
                    shopActorName = shopActor.name;
                    this.currentShopActorUuid = shopActorUuid;

                    // Pre-cache shop items when entering a shop or before cache is populated
                    if (prevShopActorUuid !== shopActorUuid || this.searchableItems === null) {
                        const shopData = await services.itemDataServices.getShopItems(shopActorUuid);
                        this.searchableItems = shopData?.filteredItems?.items || [];
                    }
                }
            } catch (err) {
                console.error("Marketplace | Failed to fetch shop actor data for MarketShouter:", err);
            }
        } else {
            this.currentShopActorUuid = null;
            this.searchableItems = null;
        }

        this._lastRenderedState = snapshot;
        this._lastRenderedStateKey = this._serializeVisibleState(snapshot);

        return {
            itemCount,
            shopActorImg,
            shopActorName,
            isGM,
            pendingCount,
            showItemBuilder,
            customButtons,
            positionClass
        };
    }

    /** @override */
    _onRender(context, options) {
        super._onRender(context, options);

        const container = this.element.querySelector(".marketshouter-container");
        const searchInput = this.element.querySelector(".marketshouter-search");
        const clearBtn = this.element.querySelector(".marketshouter-clear-btn");
        const resultsPanel = this.element.querySelector(".marketshouter-results");
        const resultsList = this.element.querySelector(".marketshouter-results-list");
        const resultsCountSpan = this.element.querySelector(".results-count");

        if (!container || !searchInput || !resultsPanel) return;

        // Dynamic positioning calculation and observers
        if (this._sidebarObserver) {
            this._sidebarObserver.disconnect();
            this._sidebarObserver = null;
        }
        if (this._bottomLeftObserver) {
            this._bottomLeftObserver.disconnect();
            this._bottomLeftObserver = null;
        }
        window.removeEventListener("resize", this._onWindowResize);

        this.updatePosition();

        const position = game.settings.get("sr5-marketplace", "marketshouterPosition") || "top-right";
        if (position === "top-right") {
            const sidebar = document.getElementById("sidebar");
            if (sidebar) {
                this._sidebarObserver = new ResizeObserver(() => {
                    this.updatePosition();
                });
                this._sidebarObserver.observe(sidebar);
            }
        } else if (position === "bottom-left") {
            window.addEventListener("resize", this._onWindowResize);
            this._bottomLeftObserver = new MutationObserver(() => {
                this.updatePosition();
            });
            this._bottomLeftObserver.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ["class", "style"]
            });
        }

        // Add action button listeners
        const buttons = this.element.querySelectorAll(".marketshouter-icon-btn");
        buttons.forEach(btn => {
            btn.addEventListener("click", (event) => {
                const action = btn.dataset.action;
                const customId = btn.dataset.customId;
                if (customId) {
                    const customBtn = MarketShouterApp.registeredButtons.get(customId);
                    if (customBtn && typeof customBtn.onClick === "function") {
                        customBtn.onClick(event);
                    }
                } else if (action === "openMarketplace") {
                    this._openMarketplace();
                } else if (action === "openCart") {
                    this._openMarketplace("shoppingCart");
                } else if (action === "openReview") {
                    this._openMarketplace("orderReview");
                } else if (action === "openBuilder") {
                    game.sr5marketplace.api.itemBuilder.open();
                }
            });
        });

        // Search Input Events
        searchInput.addEventListener("input", (event) => {
            this.searchQuery = event.target.value.trim().toLowerCase();
            this._handleSearch(resultsPanel, resultsList, resultsCountSpan, clearBtn);
        });

        searchInput.addEventListener("focus", () => {
            if (this.searchQuery.length >= 2) {
                resultsPanel.classList.remove("is-hidden");
            }
        });

        // Clear Search Button
        clearBtn.addEventListener("click", () => {
            searchInput.value = "";
            this.searchQuery = "";
            this._handleSearch(resultsPanel, resultsList, resultsCountSpan, clearBtn);
            searchInput.focus();
        });

        // Global Outside click listener to dismiss search dropdown
        const outsideClickListener = (event) => {
            if (!this.element.contains(event.target)) {
                resultsPanel.classList.add("is-hidden");
            }
        };

        document.removeEventListener("click", this._globalClickListener);
        this._globalClickListener = outsideClickListener;
        document.addEventListener("click", this._globalClickListener);
    }

    /**
     * Handles search filtering against flat cache and renders the results.
     */
    _handleSearch(resultsPanel, resultsList, resultsCountSpan, clearBtn) {
        if (!clearBtn || !resultsPanel || !resultsList) return;

        // Toggle clear button
        if (this.searchQuery.length > 0) {
            clearBtn.classList.remove("is-hidden");
        } else {
            clearBtn.classList.add("is-hidden");
        }

        // Must have at least 2 characters to trigger search
        if (this.searchQuery.length < 2) {
            resultsPanel.classList.add("is-hidden");
            resultsList.innerHTML = "";
            return;
        }

        // Get indexed items or shop-specific items
        const allItems = this.searchableItems || services.itemDataServices.getItems();

        // Filter items
        this.matchedItems = allItems.filter(item => {
            const nameMatch = item.name?.toLowerCase().includes(this.searchQuery);
            const typeMatch = item.type?.toLowerCase().includes(this.searchQuery);
            const catMatch = item.system?.category?.toLowerCase().includes(this.searchQuery);
            return nameMatch || typeMatch || catMatch;
        });

        // Limit to 15 items for top-tier performance
        const displayItems = this.matchedItems.slice(0, 15);

        // Update count text
        if (resultsCountSpan) {
            resultsCountSpan.textContent = this.matchedItems.length === 1
                ? game.i18n.localize("SR5Marketplace.Marketshouter.ItemFound")
                : game.i18n.format("SR5Marketplace.Marketshouter.ItemsFound", { count: this.matchedItems.length });
        }

        if (displayItems.length === 0) {
            resultsList.innerHTML = `
                <li class="no-results-item">
                    <i class="fas fa-exclamation-circle"></i>
                    <span>${game.i18n.localize("SR5Marketplace.Marketshouter.NoMatchingItemsFound")}</span>
                </li>
            `;
        } else {
            resultsList.innerHTML = displayItems.map(item => {
                const img = services.itemDataServices.getRepresentativeImage(item);
                const cost = item.system?.technology?.cost ?? item.system?.karma ?? "";
                const isKarma = item.system?.karma !== undefined && item.system?.karma !== null;
                const costDisplay = cost ? `${cost} ${isKarma ? "Karma" : "¥"}` : "";

                // Format type beautifully
                const formattedType = item.type.charAt(0).toUpperCase() + item.type.slice(1).replace(/_/g, " ");

                return `
                    <li class="marketshouter-result-item" data-uuid="${item.uuid}">
                        <img class="item-thumb" src="/${img}" onerror="this.src='/icons/svg/mystery-man.svg'">
                        <div class="item-meta">
                            <span class="item-name">${item.name}</span>
                            <span class="item-type">${formattedType}</span>
                        </div>
                        ${costDisplay ? `<span class="item-price">${costDisplay}</span>` : ""}
                    </li>
                `;
            }).join("");

            // Add click listeners to items
            const items = resultsList.querySelectorAll(".marketshouter-result-item");
            items.forEach(el => {
                el.addEventListener("click", () => {
                    const uuid = el.dataset.uuid;
                    const clickedItem = displayItems.find(i => i.uuid === uuid);
                    this._onSelectItem(clickedItem, resultsPanel);
                });
            });
        }

        resultsPanel.classList.remove("is-hidden");
    }

    /**
     * Executes when an item in the search results is clicked.
     * Launches the main marketplace on the correct tab category!
     */
    _onSelectItem(item, resultsPanel) {
        if (!item) return;

        // Dismiss dropdown
        if (resultsPanel) {
            resultsPanel.classList.add("is-hidden");
        }

        // Clean search input
        const searchInput = this.element.querySelector(".marketshouter-search");
        if (searchInput) {
            searchInput.value = "";
            this.searchQuery = "";
            const clearBtn = this.element.querySelector(".marketshouter-clear-btn");
            if (clearBtn) clearBtn.classList.add("is-hidden");
        }

        // Determine correct category key for inGameMarketplace
        const categoryKey = this._getCategoryKeyForRawItem(item);

        let marketplace = foundry.applications.instances.get("inGameMarketplace");
        if (!marketplace) {
            marketplace = new inGameMarketplace({
                initialSearchTerm: item.name,
                shopActorUuid: this.currentShopActorUuid
            });
        } else {
            marketplace.initialSearchTerm = item.name;
            if (this.currentShopActorUuid) {
                marketplace.shopActorUuid = this.currentShopActorUuid;
                marketplace.selectedSource = this.currentShopActorUuid;
            }
        }

        if (categoryKey) {
            marketplace.selectedKey = categoryKey;
        }

        // Open/Render main marketplace
        marketplace.render(true);
    }

    /**
     * Opens the main marketplace app, optionally directly on a specific tab.
     */
    _openMarketplace(tabGroup = "shop") {
        let marketplace = foundry.applications.instances.get("inGameMarketplace");
        if (!marketplace) {
            marketplace = new inGameMarketplace({
                shopActorUuid: this.currentShopActorUuid
            });
        } else {
            if (this.currentShopActorUuid) {
                marketplace.shopActorUuid = this.currentShopActorUuid;
                marketplace.selectedSource = this.currentShopActorUuid;
            }
        }
        marketplace.tabGroups.main = tabGroup;
        marketplace.render(true);
    }

    /**
     * Helper to map raw item type and system data to inGameMarketplace's category keys.
     */
    _getCategoryKeyForRawItem(item) {
        const type = item.type;
        if (type === "weapon") {
            const cat = item.system?.category;
            if (cat === "range") return "rangedWeapons";
            if (cat === "melee") return "meleeWeapons";
            return "rangedWeapons"; // default
        }
        if (type === "modification") {
            const sub = item.system?.type;
            if (sub === "weapon") return "weaponMods";
            if (sub === "armor") return "armorMods";
            if (sub === "vehicle" || sub === "drone") return "vehicleMods";
            return "weaponMods";
        }
        if (type === "ammo") return "ammo";
        if (type === "adept_power") return "adeptPower";
        if (type === "quality") return "qualitys";
        if (type === "spell") return "spells";
        if (type === "device") return "devices";
        if (type === "vehicle") {
            const isDrone = item.system?.isDrone || item.system?.isdrone || false;
            return isDrone ? "drones" : "vehicles";
        }

        if (["armor", "cyberware", "bioware", "equipment", "metamagic", "echo", "complex_form"].includes(type)) {
            return type;
        }
        return null;
    }

    /**
     * Dynamically calculates and updates the position of the marketshouter capsule bar
     * to prevent it from covering the Foundry sidebar when open or collapsed.
     */
    updatePosition() {
        if (!this.element) return;
        const container = this.element.querySelector(".marketshouter-container");
        if (!container) return;

        const position = game.settings.get("sr5-marketplace", "marketshouterPosition") || "top-right";
        const hasOpenWindow = !!document.querySelector(
            "#inGameMarketplace:not(.minimized), #itemBuilder:not(.minimized), .itemBuilder:not(.minimized), .sr5-marketplace:not(.marketshouter-app):not(.minimized)"
        );

        if (hasOpenWindow) {
            this.element.style.zIndex = "25";
            container.style.zIndex = "25";
        } else {
            container.style.zIndex = "";
        }

        if (position === "top-right") {
            if (!hasOpenWindow) this.element.style.zIndex = "1000";
            container.style.left = "";
            container.style.bottom = "";
            container.style.top = "";
            const sidebar = document.getElementById("sidebar");
            if (sidebar) {
                const sidebarWidth = sidebar.offsetWidth || 0;
                container.style.right = `${sidebarWidth + 8}px`;
            } else {
                const sidebarCollapsed = ui.sidebar?.collapsed ?? true;
                if (sidebarCollapsed) {
                    container.style.right = "40px"; // Default fallback (32px sidebar + 8px gap)
                } else {
                    container.style.right = "308px"; // Default fallback (300px sidebar + 8px gap)
                }
            }
            return;
        }

        if (position === "top-center") {
            if (!hasOpenWindow) this.element.style.zIndex = "1000";
            container.style.right = "";
            container.style.left = "";
            container.style.bottom = "";
            container.style.top = "";
            return;
        }

        if (position === "bottom-left") {
            if (!hasOpenWindow) this.element.style.zIndex = "105";
            container.style.right = "";
            container.style.top = "";

            const shadowsHud = document.getElementById("shadows-hud-root");
            if (shadowsHud && !shadowsHud.classList.contains("hidden")) {
                const hudRect = shadowsHud.getBoundingClientRect();
                if (hudRect.height > 0) {
                    // Position cleanly 8px above the top of Shadows HUD
                    const bottomGap = window.innerHeight - hudRect.top + 8;
                    container.style.bottom = `${Math.round(bottomGap)}px`;
                    container.style.left = `${Math.round(hudRect.left)}px`;
                    return;
                }
            }

            // Fallback to native Foundry player list / latency bar
            const players = document.getElementById("players");
            if (players && players.style.display !== "none") {
                const playersRect = players.getBoundingClientRect();
                if (playersRect.height > 0 && playersRect.top < window.innerHeight) {
                    const bottomGap = window.innerHeight - playersRect.top + 8;
                    container.style.bottom = `${Math.round(bottomGap)}px`;
                    container.style.left = `${Math.round(playersRect.left)}px`;
                    return;
                }
            }

            // Default fallback for bottom-left if no element detected
            container.style.bottom = "55px";
            container.style.left = "15px";
        }
    }

    /** @override */
    async close(options = {}) {
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
            this._refreshTimer = null;
        }
        this._refreshForce = false;
        if (this._globalClickListener) {
            document.removeEventListener("click", this._globalClickListener);
        }
        if (this._sidebarObserver) {
            this._sidebarObserver.disconnect();
            this._sidebarObserver = null;
        }
        if (this._bottomLeftObserver) {
            this._bottomLeftObserver.disconnect();
            this._bottomLeftObserver = null;
        }
        window.removeEventListener("resize", this._onWindowResize);
        return super.close(options);
    }

    /** @type {Map<string, object>} */
    static registeredButtons = new Map();

    /**
     * Registers a custom button to appear in the MarketShouter capsule bar.
     * @param {string} id - Unique identifier for the button.
     * @param {object} config - Button configuration.
     */
    static registerButton(id, config) {
        if (!id || !config) return;
        MarketShouterApp.registeredButtons.set(id, { id, order: 100, ...config });
        console.log(`SR5 Marketplace | Registered MarketShouter button: ${id}`);
        const app = foundry.applications.instances.get("marketshouter");
        if (app && app.rendered) {
            app.scheduleRefresh({ force: true });
        }
    }

    /**
     * Renders or re-renders the current MarketShouter application instance.
     * @param {object} [options={}]
     * @param {boolean} [options.force=false]
     */
    static renderApp({ force = false } = {}) {
        const app = foundry.applications.instances.get("marketshouter");
        if (app && app.rendered) {
            app.scheduleRefresh({ force });
        }
    }

    /**
     * Global static initializer that handles rendering the single instance.
     */
    static initialize() {
        let app = foundry.applications.instances.get("marketshouter");
        if (!app) {
            app = new MarketShouterApp();
        }
        app.render(true);
    }
}
