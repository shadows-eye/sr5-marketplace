/**
 * @services Holds all services in a folder namespaced imported.
 * @example services.basketService
 */
import * as services from "../services/_module.mjs";
import { inGameMarketplace } from "./inGameMarketplace.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class MarketShouterApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static REFRESH_DEBOUNCE_MS = 60;
    static COLLAPSE_DELAY_MS = 280;

    constructor(options = {}) {
        super(options);
        this.basketService = new services.BasketService();
        this.searchQuery = "";
        this.matchedItems = [];
        this.currentShopActorUuid = null;
        this.searchableItems = null;
        this._sidebarObserver = null;
        this._bottomLeftResizeObserver = null;
        this._bottomLeftAttrObserver = null;
        this._bottomLeftMountObserver = null;
        this._observedBottomLeftTargets = new Set();
        this._windowClassObservers = new Map();
        this._positionRafId = null;
        this._readyRafId = null;
        this._refreshTimer = null;
        this._refreshForce = false;
        this._lastRenderedStateKey = null;
        this._lastRenderedSnapshot = null;
        this._isExpanded = false;
        this._isHovered = false;
        this._isFocused = false;
        this._collapseTimer = null;
        this._resultsVisible = false;
        this._preservedSearchState = null;
        this._preparingContext = false;
        this._needsPostRenderRefresh = false;
        this._onWindowResize = () => this.schedulePositionUpdate();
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
     * Checks whether user update changes include setting or unsetting the Marketplace basket flag.
     * @param {object} changes
     * @returns {boolean}
     */
    static hasBasketFlagChange(changes) {
        if (!changes) return false;
        return (
            foundry.utils.hasProperty(changes, "flags.sr5-marketplace.basket")
            || foundry.utils.hasProperty(changes, "flags.sr5-marketplace.-=basket")
        );
    }

    /**
     * Filters `updateUser` hook events to basket flag updates relevant to the current client.
     * @param {object} user
     * @param {object} changes
     * @returns {boolean}
     */
    static shouldRefreshForUserUpdate(user, changes) {
        if (!MarketShouterApp.hasBasketFlagChange(changes)) return false;
        return Boolean(game.user?.isGM || user?.id === game.user?.id);
    }

    /**
     * Filters `createRegion` / `deleteRegion` hook events to shop-linked regions
     * when this client controls a token or is currently displaying that shop.
     * @param {object} regionDoc
     * @returns {boolean}
     */
    static shouldRefreshForRegionLifecycle(regionDoc) {
        const shopActorUuid = regionDoc?.flags?.["sr5-marketplace"]?.shopActorUuid;
        if (!shopActorUuid) return false;
        if (canvas?.tokens?.controlled?.length) return true;
        const shouter = foundry.applications?.instances?.get("marketshouter");
        return Boolean(shouter?.currentShopActorUuid && shouter.currentShopActorUuid === shopActorUuid);
    }

    /**
     * Filters `updateRegion` hook events to geometry/flag changes on shop-linked regions
     * (ignoring visibility-only updates triggered by other players' tokens).
     * @param {object} regionDoc
     * @param {object} changes
     * @returns {boolean}
     */
    static shouldRefreshForRegionUpdate(regionDoc, changes) {
        if (!MarketShouterApp.shouldRefreshForRegionLifecycle(regionDoc)) return false;
        if (!changes) return false;
        return (
            "shapes" in changes
            || "elevation" in changes
            || foundry.utils.hasProperty(changes, "flags.sr5-marketplace")
        );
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

    _getStructuralState(snapshot) {
        return {
            shopActorUuid: snapshot.shopActorUuid,
            isGM: snapshot.isGM,
            showItemBuilder: snapshot.showItemBuilder,
            customButtons: snapshot.customButtons,
            positionClass: snapshot.positionClass
        };
    }

    _serializeVisibleState(snapshot) {
        return JSON.stringify({
            ...this._getStructuralState(snapshot),
            itemCount: snapshot.itemCount,
            pendingCount: snapshot.pendingCount
        });
    }

    /**
     * Coalesces rapid reactive triggers and only re-renders when visible MarketShouter state changes.
     * @param {object} [options={}]
     * @param {boolean} [options.force=false]
     * @param {number} [options.delayMs=MarketShouterApp.REFRESH_DEBOUNCE_MS]
     */
    scheduleRefresh({ force = false, delayMs = MarketShouterApp.REFRESH_DEBOUNCE_MS } = {}) {
        if (!this.rendered && !force) {
            if (this._preparingContext) {
                this._needsPostRenderRefresh = true;
            }
            return;
        }
        this._refreshForce = this._refreshForce || force;
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
        }
        this._refreshTimer = setTimeout(() => {
            this._flushRefresh();
        }, delayMs);
    }

    _shouldStayExpanded() {
        return Boolean(
            this._isHovered
            || this._isFocused
            || this.searchQuery.length > 0
            || this._resultsVisible
        );
    }

    _cancelCollapseTimer() {
        if (this._collapseTimer) {
            clearTimeout(this._collapseTimer);
            this._collapseTimer = null;
        }
    }

    _setExpanded(expanded) {
        const next = Boolean(expanded);
        this._isExpanded = next;
        const container = this.element?.querySelector(".marketshouter-container");
        if (container && container.classList.contains("is-expanded") !== next) {
            container.classList.toggle("is-expanded", next);
        }
    }

    _scheduleCollapse(delayMs = MarketShouterApp.COLLAPSE_DELAY_MS) {
        if (this._shouldStayExpanded()) return;
        this._cancelCollapseTimer();
        this._collapseTimer = setTimeout(() => {
            this._collapseTimer = null;
            if (!this._shouldStayExpanded()) {
                this._setExpanded(false);
            }
        }, delayMs);
    }

    _expand() {
        this._cancelCollapseTimer();
        this._setExpanded(true);
    }

    _setResultsVisible(resultsPanel, visible) {
        const next = Boolean(visible);
        resultsPanel?.classList?.toggle("is-hidden", !next);
        this._resultsVisible = next;
    }

    _onPointerEnter() {
        this._isHovered = true;
        this._expand();
    }

    _onPointerLeave() {
        this._isHovered = false;
        this._scheduleCollapse();
    }

    _onFocusIn() {
        this._isFocused = true;
        this._expand();
    }

    _onFocusOut(event, container) {
        if (event?.relatedTarget && container?.contains(event.relatedTarget)) {
            return;
        }
        this._isFocused = false;
        this._scheduleCollapse();
    }

    _canPatchBadgesInPlace(prev, next) {
        if (!prev || !next || !this.rendered || !this.element) return false;
        return JSON.stringify(this._getStructuralState(prev)) === JSON.stringify(this._getStructuralState(next));
    }

    _syncButtonBadge(button, count, extraClass = "") {
        if (!button) return;
        let badge = button.querySelector(".marketshouter-badge");
        if (count > 0) {
            if (!badge) {
                badge = document.createElement("span");
                badge.className = extraClass ? `marketshouter-badge ${extraClass}` : "marketshouter-badge";
                button.appendChild(badge);
            }
            badge.textContent = String(count);
        } else if (badge) {
            badge.remove();
        }
    }

    _patchBadgesInPlace(snapshot) {
        const basketBtn = this.element?.querySelector(".marketshouter-basket-btn");
        this._syncButtonBadge(basketBtn, snapshot.itemCount);
        if (snapshot.isGM) {
            const megaBtn = this.element?.querySelector(".marketshouter-megaphone-btn");
            this._syncButtonBadge(megaBtn, snapshot.pendingCount, "megaphone-badge");
        }
        this._lastRenderedSnapshot = snapshot;
        this._lastRenderedStateKey = this._serializeVisibleState(snapshot);
    }

    _captureSearchState() {
        if (!this.element) return null;
        const searchInput = this.element.querySelector(".marketshouter-search");
        if (!searchInput) return null;
        return {
            value: searchInput.value ?? "",
            selectionStart: searchInput.selectionStart ?? null,
            selectionEnd: searchInput.selectionEnd ?? null,
            focused: document.activeElement === searchInput,
            resultsVisible: this._resultsVisible,
            expanded: this._isExpanded
        };
    }

    /** @override */
    async _preRender(context, options) {
        if (super._preRender) await super._preRender(context, options);
        this._preservedSearchState = this._captureSearchState();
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
        if (!force && this._canPatchBadgesInPlace(this._lastRenderedSnapshot, snapshot)) {
            this._patchBadgesInPlace(snapshot);
            return;
        }
        this.render({ force });
    }

    /** @override */
    async _prepareContext(options) {
        this._preparingContext = true;
        try {
            this._preservedSearchState = this.element ? this._captureSearchState() : null;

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
            if (shopActorUuid) {
                try {
                    const shopActor = await fromUuid(shopActorUuid);
                    if (shopActor) {
                        shopActorImg = shopActor.img;
                        shopActorName = shopActor.name;
                        this.currentShopActorUuid = shopActorUuid;

                        // Pre-cache shop items
                        const shopData = await services.itemDataServices.getShopItems(shopActorUuid);
                        this.searchableItems = shopData?.filteredItems?.items || [];
                    }
                } catch (err) {
                    console.error("Marketplace | Failed to fetch shop actor data for MarketShouter:", err);
                }
            } else {
                this.currentShopActorUuid = null;
                this.searchableItems = null;
            }

            this._lastRenderedSnapshot = snapshot;
            this._lastRenderedStateKey = this._serializeVisibleState(snapshot);

            const initialPositionStyle = this._buildInitialContainerStyle(
                this._computePositionStyles(positionClass)
            );
            const searchValue = this._preservedSearchState?.value ?? this.searchQuery;
            const isExpanded = Boolean(this._preservedSearchState?.expanded || this._shouldStayExpanded());

            return {
                itemCount,
                shopActorImg,
                shopActorName,
                isGM,
                pendingCount,
                showItemBuilder,
                customButtons,
                positionClass,
                initialPositionStyle,
                isExpanded,
                searchQuery: searchValue
            };
        } finally {
            this._preparingContext = false;
        }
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

        // Clean up prior observers/frames, apply exact position synchronously, then enable smooth post-mount transitions
        this._teardownPositionObservers();
        this.updatePosition();
        this._readyRafId = requestAnimationFrame(() => {
            this._readyRafId = null;
            container.classList.add("is-positioned");
        });

        const position = game.settings.get("sr5-marketplace", "marketshouterPosition") || "top-right";
        this._setupPositionObservers(position);

        // Re-sync hover state against the newly mounted container so a full render cannot strand _isHovered = true
        if (this._isHovered) {
            this._isHovered = typeof container.matches === "function" ? container.matches(":hover") : false;
        }

        // Expand/collapse hysteresis handlers
        container.addEventListener("pointerenter", () => this._onPointerEnter());
        container.addEventListener("pointerleave", () => this._onPointerLeave());
        container.addEventListener("focusin", () => this._onFocusIn());
        container.addEventListener("focusout", (event) => this._onFocusOut(event, container));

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
            if (this.searchQuery.length > 0) {
                this._expand();
            } else {
                this._scheduleCollapse();
            }
        });

        searchInput.addEventListener("focus", () => {
            this._onFocusIn();
            if (this.searchQuery.length >= 2) {
                this._setResultsVisible(resultsPanel, true);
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
            if (!this.element || this.element.contains(event.target)) return;
            this._setResultsVisible(resultsPanel, false);
            if (!this._shouldStayExpanded()) {
                this._scheduleCollapse(0);
            }
        };

        document.removeEventListener("click", this._globalClickListener);
        this._globalClickListener = outsideClickListener;
        document.addEventListener("click", this._globalClickListener);

        // Restore preserved search input, focus, selection, and results across structural re-renders
        const preserved = this._preservedSearchState;
        this._preservedSearchState = null;
        if (preserved) {
            searchInput.value = preserved.value;
            this.searchQuery = preserved.value.trim().toLowerCase();
            if (this.searchQuery.length > 0) {
                clearBtn.classList.remove("is-hidden");
            }
            if (preserved.resultsVisible && this.searchQuery.length >= 2) {
                this._handleSearch(resultsPanel, resultsList, resultsCountSpan, clearBtn);
            } else {
                this._resultsVisible = false;
            }
            if (preserved.focused) {
                this._isFocused = true;
                searchInput.focus({ preventScroll: true });
                if (preserved.selectionStart !== null && preserved.selectionEnd !== null) {
                    try {
                        searchInput.setSelectionRange(preserved.selectionStart, preserved.selectionEnd);
                    } catch {
                        // Ignore inputs that do not support selection ranges
                    }
                }
            } else {
                this._isFocused = false;
            }

            if (this._shouldStayExpanded()) {
                this._expand();
            } else if (preserved.expanded) {
                this._setExpanded(true);
                this._scheduleCollapse();
            } else {
                this._setExpanded(false);
            }
        } else if (this._shouldStayExpanded()) {
            this._expand();
        } else {
            this._setExpanded(false);
        }

        if (this._needsPostRenderRefresh) {
            this._needsPostRenderRefresh = false;
            this.scheduleRefresh();
        }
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
            this._setResultsVisible(resultsPanel, false);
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
                const isKarma = item.system?.karma !== undefined && item.system?.karma !== null;
                const numericCost = isKarma
                    ? services.systemDataModel.getKarma(item)
                    : services.systemDataModel.getCost(item);
                const costDisplay = numericCost > 0
                    ? `${numericCost} ${isKarma ? "Karma" : "¥"}`
                    : "";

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

        this._setResultsVisible(resultsPanel, true);
    }

    /**
     * Executes when an item in the search results is clicked.
     * Launches the main marketplace on the correct tab category!
     */
    _onSelectItem(item, resultsPanel) {
        if (!item) return;

        // Dismiss dropdown
        this._setResultsVisible(resultsPanel, false);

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

    _applyAnchorRectAbove(base, rect) {
        const bottomGap = window.innerHeight - rect.top + 8;
        base.bottom = `${Math.round(bottomGap)}px`;
        base.left = `${Math.round(rect.left)}px`;
        return base;
    }

    _computePositionStyles(position) {
        const hasOpenWindow = !!document.querySelector(
            "#inGameMarketplace:not(.minimized), #itemBuilder:not(.minimized), .itemBuilder:not(.minimized), .sr5-marketplace:not(.marketshouter-app):not(.minimized)"
        );

        const base = {
            appZIndex: hasOpenWindow ? "25" : (position === "bottom-left" ? "105" : "1000"),
            containerZIndex: hasOpenWindow ? "25" : "",
            top: "",
            right: "",
            bottom: "",
            left: ""
        };

        if (position === "top-right") {
            const sidebar = document.getElementById("sidebar");
            if (sidebar) {
                const sidebarWidth = sidebar.offsetWidth || 0;
                base.right = `${sidebarWidth + 8}px`;
            } else {
                const sidebarCollapsed = ui.sidebar?.collapsed ?? true;
                base.right = sidebarCollapsed ? "40px" : "308px";
            }
            return base;
        }

        if (position === "top-center") {
            return base;
        }

        if (position === "bottom-left") {
            const shadowsHud = document.getElementById("shadows-hud-root");
            if (shadowsHud && !shadowsHud.classList.contains("hidden")) {
                const hudRect = shadowsHud.getBoundingClientRect();
                if (hudRect.height > 0) {
                    return this._applyAnchorRectAbove(base, hudRect);
                }
            }

            const players = document.getElementById("players");
            if (players && players.style.display !== "none") {
                const playersRect = players.getBoundingClientRect();
                if (playersRect.height > 0 && playersRect.top < window.innerHeight) {
                    return this._applyAnchorRectAbove(base, playersRect);
                }
            }

            base.bottom = "55px";
            base.left = "15px";
        }

        return base;
    }

    _buildInitialContainerStyle(styles) {
        const decls = [];
        if (styles.containerZIndex) decls.push(`z-index: ${styles.containerZIndex}`);
        if (styles.top) decls.push(`top: ${styles.top}`);
        if (styles.right) decls.push(`right: ${styles.right}`);
        if (styles.bottom) decls.push(`bottom: ${styles.bottom}`);
        if (styles.left) decls.push(`left: ${styles.left}`);
        return decls.length ? `${decls.join("; ")};` : "";
    }

    _setStyleIfChanged(el, prop, value) {
        if (!el) return false;
        const normalized = value ?? "";
        if (el.style[prop] === normalized) return false;
        el.style[prop] = normalized;
        return true;
    }

    /**
     * Coalesces position recalculations to once per animation frame.
     */
    schedulePositionUpdate() {
        if (this._positionRafId != null) return;
        this._positionRafId = requestAnimationFrame(() => {
            this._positionRafId = null;
            this.updatePosition();
        });
    }

    _syncBottomLeftTargets() {
        const nextTargets = [
            document.getElementById("shadows-hud-root"),
            document.getElementById("players")
        ].filter(Boolean);

        // Remove stale targets
        let removedAny = false;
        for (const prev of Array.from(this._observedBottomLeftTargets)) {
            if (!nextTargets.includes(prev)) {
                this._bottomLeftResizeObserver?.unobserve(prev);
                this._observedBottomLeftTargets.delete(prev);
                removedAny = true;
            }
        }

        // Re-bind attribute observer when stale nodes are removed since MutationObserver lacks unobserve()
        if (removedAny && this._bottomLeftAttrObserver) {
            this._bottomLeftAttrObserver.disconnect();
            for (const remaining of this._observedBottomLeftTargets) {
                this._bottomLeftAttrObserver.observe(remaining, {
                    attributes: true,
                    attributeFilter: ["class", "style"],
                    subtree: false
                });
            }
        }

        // Observe newly mounted targets (only non-subtree attributes + resize, never MarketShouter itself)
        for (const target of nextTargets) {
            if (this._observedBottomLeftTargets.has(target)) continue;
            this._observedBottomLeftTargets.add(target);
            this._bottomLeftResizeObserver?.observe(target);
            this._bottomLeftAttrObserver?.observe(target, {
                attributes: true,
                attributeFilter: ["class", "style"],
                subtree: false
            });
        }
    }

    _setupPositionObservers(position) {
        // Observe any Marketplace / ItemBuilder windows already mounted before MarketShouter rendered
        const existingWindows = document.querySelectorAll(
            "#inGameMarketplace, #itemBuilder, .itemBuilder, .sr5-marketplace:not(.marketshouter-app)"
        );
        for (const winEl of existingWindows) {
            const key = winEl.id || winEl.dataset?.appid || "sr5-marketplace-window";
            if (!this._windowClassObservers.has(key)) {
                this.observeWindowElement(key, winEl);
            }
        }

        if (position === "top-right") {
            const sidebar = document.getElementById("sidebar");
            if (sidebar) {
                this._sidebarObserver = new ResizeObserver(() => {
                    this.schedulePositionUpdate();
                });
                this._sidebarObserver.observe(sidebar);
            }
            return;
        }

        if (position === "bottom-left") {
            window.addEventListener("resize", this._onWindowResize);
            this._bottomLeftResizeObserver = new ResizeObserver(() => {
                this.schedulePositionUpdate();
            });
            this._bottomLeftAttrObserver = new MutationObserver((records) => {
                for (const rec of records) {
                    if (this.element?.contains(rec.target)) continue;
                    this.schedulePositionUpdate();
                    break;
                }
            });
            this._syncBottomLeftTargets();

            this._bottomLeftMountObserver = new MutationObserver((records) => {
                for (const rec of records) {
                    if (this.element?.contains(rec.target)) continue;
                    const nodes = [...(rec.addedNodes || []), ...(rec.removedNodes || [])];
                    const touchedTarget = nodes.some((node) =>
                        node?.id === "shadows-hud-root"
                        || node?.id === "players"
                        || Boolean(node?.querySelector?.("#shadows-hud-root, #players"))
                    );
                    if (touchedTarget) {
                        this._syncBottomLeftTargets();
                        this.schedulePositionUpdate();
                        break;
                    }
                }
            });
            if (document.body) {
                this._bottomLeftMountObserver.observe(document.body, {
                    childList: true,
                    subtree: true,
                    attributes: false
                });
            }
        }
    }

    _teardownPositionObservers() {
        if (this._positionRafId != null) {
            cancelAnimationFrame(this._positionRafId);
            this._positionRafId = null;
        }
        if (this._readyRafId != null) {
            cancelAnimationFrame(this._readyRafId);
            this._readyRafId = null;
        }
        if (this._sidebarObserver) {
            this._sidebarObserver.disconnect();
            this._sidebarObserver = null;
        }
        if (this._bottomLeftResizeObserver) {
            this._bottomLeftResizeObserver.disconnect();
            this._bottomLeftResizeObserver = null;
        }
        if (this._bottomLeftAttrObserver) {
            this._bottomLeftAttrObserver.disconnect();
            this._bottomLeftAttrObserver = null;
        }
        if (this._bottomLeftMountObserver) {
            this._bottomLeftMountObserver.disconnect();
            this._bottomLeftMountObserver = null;
        }
        this._observedBottomLeftTargets.clear();
        window.removeEventListener("resize", this._onWindowResize);
    }

    /**
     * Observes a Marketplace or ItemBuilder window element's class list for minimize/maximize state changes.
     * @param {string} appId
     * @param {HTMLElement} element
     */
    observeWindowElement(appId, element) {
        if (!appId || !element || this.element?.contains(element)) return;
        this.unobserveWindowElement(appId);
        const observer = new MutationObserver(() => {
            this.schedulePositionUpdate();
        });
        observer.observe(element, {
            attributes: true,
            attributeFilter: ["class"],
            subtree: false
        });
        this._windowClassObservers.set(appId, observer);
    }

    /**
     * Stops observing a tracked application window element.
     * @param {string} appId
     */
    unobserveWindowElement(appId) {
        const existing = this._windowClassObservers.get(appId);
        if (existing) {
            existing.disconnect();
            this._windowClassObservers.delete(appId);
        }
    }

    /**
     * Dynamically calculates and updates the position of the marketshouter capsule bar
     * idempotently (skipping style mutations when computed layout and z-index are unchanged).
     * @returns {boolean} True if any DOM style property changed.
     */
    updatePosition() {
        if (!this.element) return false;
        const container = this.element.querySelector(".marketshouter-container");
        if (!container) return false;

        const position = game.settings.get("sr5-marketplace", "marketshouterPosition") || "top-right";
        const next = this._computePositionStyles(position);

        let didMutate = false;
        didMutate = this._setStyleIfChanged(this.element, "zIndex", next.appZIndex) || didMutate;
        didMutate = this._setStyleIfChanged(container, "zIndex", next.containerZIndex) || didMutate;
        didMutate = this._setStyleIfChanged(container, "top", next.top) || didMutate;
        didMutate = this._setStyleIfChanged(container, "right", next.right) || didMutate;
        didMutate = this._setStyleIfChanged(container, "bottom", next.bottom) || didMutate;
        didMutate = this._setStyleIfChanged(container, "left", next.left) || didMutate;

        return didMutate;
    }

    /** @override */
    async close(options = {}) {
        this._cancelCollapseTimer();
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
            this._refreshTimer = null;
        }
        this._refreshForce = false;
        if (this._globalClickListener) {
            document.removeEventListener("click", this._globalClickListener);
            this._globalClickListener = null;
        }
        this._teardownPositionObservers();
        for (const appId of Array.from(this._windowClassObservers.keys())) {
            this.unobserveWindowElement(appId);
        }
        this._lastRenderedStateKey = null;
        this._lastRenderedSnapshot = null;
        this._preservedSearchState = null;
        this._isExpanded = false;
        this._isHovered = false;
        this._isFocused = false;
        this._resultsVisible = false;
        this._preparingContext = false;
        this._needsPostRenderRefresh = false;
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
