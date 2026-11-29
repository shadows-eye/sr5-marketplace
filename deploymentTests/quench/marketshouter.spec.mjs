/**
 * @fileoverview Quench integration tests for MarketShouter reactivity,
 * positioning idempotency, expand/collapse hysteresis, and renderTemplate migration.
 */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function registerMarketShouterBatch(quench) {
    quench.registerBatch(
        "sr5marketplace.marketshouter",
        function (context) {
            const { describe, it, assert, beforeEach, afterEach } = context;

            let shouter;
            let originalSetFlag;
            let originalBasketFlag;
            let setFlagCalls = [];

            beforeEach(() => {
                shouter = foundry.applications.instances.get("marketshouter");
                setFlagCalls = [];
                originalSetFlag = game.user.setFlag.bind(game.user);
                originalBasketFlag = foundry.utils.deepClone(game.user.getFlag("sr5-marketplace", "basket"));
            });

            afterEach(async () => {
                if (originalSetFlag) {
                    game.user.setFlag = originalSetFlag;
                }
                if (shouter?.element) {
                    const container = shouter.element.querySelector(".marketshouter-container");
                    const input = shouter.element.querySelector(".marketshouter-search");
                    if (input) {
                        input.value = "";
                        input.blur?.();
                    }
                    shouter.searchQuery = "";
                    shouter._resultsVisible = false;
                    shouter._isHovered = false;
                    shouter._isFocused = false;
                    shouter._cancelCollapseTimer?.();
                    shouter._setExpanded?.(false);
                    container?.classList.remove("is-expanded");
                    shouter.element.querySelector(".marketshouter-results")?.classList.add("is-hidden");
                    shouter.element.querySelector(".marketshouter-clear-btn")?.classList.add("is-hidden");
                }
                if (originalBasketFlag === undefined) {
                    await game.user.unsetFlag("sr5-marketplace", "basket");
                } else {
                    await game.user.setFlag("sr5-marketplace", "basket", originalBasketFlag);
                }
                await shouter?.render?.({ force: true });
            });

            describe("MarketShouter Read-Only Context & Render Debouncing", () => {
                it("performs zero user flag writes during MarketShouter context preparation", async () => {
                    assert.isOk(shouter, "MarketShouter instance should exist");
                    game.user.setFlag = async (scope, key, value) => {
                        setFlagCalls.push({ scope, key, value });
                        return originalSetFlag(scope, key, value);
                    };

                    const count = shouter.basketService.getBasketItemCount();
                    assert.isNumber(count);
                    await shouter.basketService.getBasket(null, { readOnly: true });
                    await shouter._prepareContext({});
                    assert.equal(setFlagCalls.length, 0, "MarketShouter must never write user flags during render/context prep or readOnly getBasket");
                });

                it("skips full re-renders on unchanged state when scheduleRefresh is burst-called", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    let renderCalls = 0;
                    const origRender = shouter.render.bind(shouter);
                    shouter.render = async (opts) => {
                        renderCalls += 1;
                        return origRender(opts);
                    };

                    try {
                        for (let i = 0; i < 10; i++) {
                            shouter.scheduleRefresh({ delayMs: 20 });
                        }
                        await wait(60);
                        assert.equal(renderCalls, 0, "Unchanged state bursts must trigger zero re-renders");
                    } finally {
                        shouter.render = origRender;
                    }
                });

                it("filters irrelevant token, user, and region hook updates", () => {
                    assert.isOk(shouter, "MarketShouter instance should exist");
                    const MarketShouterCls = shouter.constructor;

                    assert.isTrue(
                        MarketShouterCls.shouldRefreshForUserUpdate(game.user, { flags: { "sr5-marketplace": { basket: {} } } }),
                        "Basket set flag update for current user should trigger refresh"
                    );
                    assert.isTrue(
                        MarketShouterCls.shouldRefreshForUserUpdate(game.user, { flags: { "sr5-marketplace": { "-=basket": null } } }),
                        "Basket unset flag update (-=basket) should trigger refresh"
                    );
                    assert.isFalse(
                        MarketShouterCls.shouldRefreshForUserUpdate(game.user, { flags: { "sr5-marketplace": { otherFlag: 1 } } }),
                        "Unrelated user flag updates must be ignored"
                    );

                    assert.isFalse(
                        MarketShouterCls.shouldRefreshForTokenUpdate({ id: "__quench_token" }, { name: "Renamed" }),
                        "Non-positional token updates must be ignored"
                    );
                    assert.isTrue(
                        MarketShouterCls.shouldRefreshForTokenLifecycle({ actor: { type: "sr5-marketplace.shop" } }),
                        "Shop token lifecycle events should trigger refresh"
                    );
                    assert.isFalse(
                        MarketShouterCls.shouldRefreshForTokenLifecycle({ id: "__nonexistent__", actor: { type: "character" } }),
                        "Unrelated uncontrolled token lifecycle events must be ignored"
                    );

                    assert.isFalse(
                        MarketShouterCls.shouldRefreshForRegionLifecycle({ flags: {} }),
                        "Non-shop region lifecycle events must be ignored"
                    );

                    const prevShopUuid = shouter.currentShopActorUuid;
                    const testShopUuid = prevShopUuid || "Actor.__quenchTestShop";
                    shouter.currentShopActorUuid = testShopUuid;
                    try {
                        const shopRegion = { flags: { "sr5-marketplace": { shopActorUuid: testShopUuid } } };
                        assert.isTrue(
                            MarketShouterCls.shouldRefreshForRegionLifecycle(shopRegion),
                            "Matching shop region lifecycle event should trigger refresh"
                        );
                        assert.isFalse(
                            MarketShouterCls.shouldRefreshForRegionUpdate(shopRegion, { visibility: 1 }),
                            "Visibility-only shop region updates must be ignored"
                        );
                        assert.isTrue(
                            MarketShouterCls.shouldRefreshForRegionUpdate(shopRegion, { shapes: [] }),
                            "Geometry updates on matching shop regions should trigger refresh"
                        );
                    } finally {
                        shouter.currentShopActorUuid = prevShopUuid;
                    }
                });
            });

            describe("MarketShouter Idempotent Positioning", () => {
                it("produces zero style mutations on repeated updatePosition() calls", () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    shouter.updatePosition();
                    const secondCallMutated = shouter.updatePosition();
                    const thirdCallMutated = shouter.updatePosition();
                    assert.isFalse(secondCallMutated, "Second updatePosition() with unchanged layout must not mutate DOM");
                    assert.isFalse(thirdCallMutated, "Third updatePosition() with unchanged layout must not mutate DOM");
                });

                it("coordinates tracked window class changes without positioning feedback loops", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    const fakeWin = document.createElement("div");
                    fakeWin.id = "__quench_fake_mp_win";
                    fakeWin.className = "sr5-marketplace";
                    document.body.appendChild(fakeWin);

                    try {
                        shouter.observeWindowElement("__quench_fake_mp_win", fakeWin);
                        fakeWin.classList.add("minimized");
                        await wait(40);
                        shouter.updatePosition();
                        assert.isFalse(shouter.updatePosition(), "Positioning must remain idempotent after window class change");
                        fakeWin.classList.remove("minimized");
                        await wait(40);
                        shouter.updatePosition();
                        assert.isFalse(shouter.updatePosition(), "Positioning must remain idempotent after restoring window class");
                    } finally {
                        shouter.unobserveWindowElement("__quench_fake_mp_win");
                        fakeWin.remove();
                    }
                });
            });

            describe("MarketShouter Expand/Collapse Stability & State Preservation", () => {
                it("maintains .is-expanded across edge pointer oscillation, collapses cleanly after leave/blur, and preserves search across updates", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    let container = shouter.element.querySelector(".marketshouter-container");
                    let searchInput = shouter.element.querySelector(".marketshouter-search");
                    assert.isOk(container, ".marketshouter-container should exist");
                    assert.isOk(searchInput, ".marketshouter-search should exist");

                    // Rapid edge pointerenter/pointerleave oscillation within hysteresis window stays expanded
                    for (let i = 0; i < 6; i++) {
                        container.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false }));
                        assert.isTrue(container.classList.contains("is-expanded"), "Container should expand on pointerenter");
                        await wait(20);
                        container.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
                        assert.isTrue(container.classList.contains("is-expanded"), "Hysteresis should prevent immediate collapse");
                        await wait(20);
                    }

                    // Focus + type search query -> survives both in-place badge update AND full structural render
                    searchInput.focus();
                    container.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
                    searchInput.value = "ares";
                    searchInput.dispatchEvent(new Event("input", { bubbles: true }));

                    const currentBasket = foundry.utils.deepClone(originalBasketFlag || { shoppingCartItems: [] });
                    currentBasket.shoppingCartItems = [...(currentBasket.shoppingCartItems || []), { itemUuid: "Item.quenchTest", buyQuantity: 1 }];
                    await game.user.setFlag("sr5-marketplace", "basket", currentBasket);
                    await wait(100);

                    assert.equal(shouter.element.querySelector(".marketshouter-search")?.value, "ares", "Search query must persist across badge updates");
                    assert.isTrue(shouter.element.querySelector(".marketshouter-container")?.classList.contains("is-expanded"), "Expanded state must persist");

                    // Structural full re-render preserves search value and expanded state
                    await shouter.render({ force: true });
                    container = shouter.element.querySelector(".marketshouter-container");
                    searchInput = shouter.element.querySelector(".marketshouter-search");
                    assert.equal(searchInput?.value, "ares", "Search query must persist across full render");
                    assert.isTrue(container?.classList.contains("is-expanded"), "Expanded state must persist across full render");

                    // Clearing query, blurring, and leaving collapses cleanly once COLLAPSE_DELAY_MS elapses
                    searchInput.value = "";
                    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
                    searchInput.blur();
                    container.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
                    container.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
                    await wait(shouter.constructor.COLLAPSE_DELAY_MS + 60);
                    assert.isFalse(container.classList.contains("is-expanded"), "Bar should collapse cleanly after pointer and focus leave");
                });

                it("does not strand hover-only expanded state open across a structural re-render", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    shouter._isHovered = true;
                    shouter._isFocused = false;
                    shouter.searchQuery = "";
                    shouter._resultsVisible = false;
                    shouter._setExpanded(true);

                    await shouter.render({ force: true });
                    await wait(shouter.constructor.COLLAPSE_DELAY_MS + 60);

                    const container = shouter.element.querySelector(".marketshouter-container");
                    assert.isFalse(container?.classList.contains("is-expanded"), "Hover-only expanded bar must collapse after structural re-render when pointer is no longer hovering");
                });
            });

            describe("SR5 0.38+ ModifiableField Cost & Availability Rendering", () => {
                it("renders numeric prices and availability strings without [object Object]", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    const sdm = game.sr5marketplace?.api?.systemDataModel;
                    const mockItems = [
                        {
                            uuid: "Compendium.test.Item.aresDevice",
                            name: "Ares Echo Unlimited",
                            type: "device",
                            system: {
                                technology: {
                                    cost: { base: 1200, value: 0, changes: [] },
                                    availability: { base: 8, value: 8, restriction: "restricted", label: "8E", changes: [] }
                                }
                            }
                        },
                        {
                            uuid: "Compendium.test.Item.aresWeapon",
                            name: "Ares Predator V",
                            type: "weapon",
                            system: {
                                technology: {
                                    cost: { base: 500, value: 750, changes: [{ type: "add", value: 250 }] },
                                    availability: { base: 5, value: 7, restriction: "restricted", label: "7R", changes: [{ type: "add", value: 2 }] }
                                }
                            }
                        },
                        {
                            uuid: "Compendium.test.Actor.aresVehicle",
                            name: "Ares Roadmaster",
                            type: "vehicle",
                            system: {
                                cost: 45000,
                                availability: { base: 10, value: 10, restriction: "restricted", label: "10R", changes: [] }
                            }
                        }
                    ];

                    if (sdm) {
                        assert.equal(sdm.getCost(mockItems[0]), 1200, "Unprepared compendium ModifiableField should fall back to base");
                        assert.equal(sdm.getCost(mockItems[1]), 750, "Modified ModifiableField should prefer value");
                        assert.equal(sdm.getCost(mockItems[2]), 45000, "Vehicle numeric cost should be read accurately");
                        assert.equal(sdm.getAvailability(mockItems[0]), "8E", "Localized AvailabilityField label should be preserved");
                        assert.equal(sdm.getAvailability(mockItems[2]), "10R", "Vehicle AvailabilityField label should be preserved");
                    }

                    const prevSearchable = shouter.searchableItems;
                    shouter.searchableItems = mockItems;
                    try {
                        const searchInput = shouter.element.querySelector(".marketshouter-search");
                        searchInput.value = "ares";
                        searchInput.dispatchEvent(new Event("input", { bubbles: true }));

                        const priceTexts = Array.from(shouter.element.querySelectorAll(".marketshouter-result-item .item-price"))
                            .map((el) => el.textContent.trim());
                        assert.include(priceTexts, "1200 ¥", "Device price should render numeric nuyen");
                        assert.include(priceTexts, "750 ¥", "Weapon price should render numeric nuyen");
                        assert.include(priceTexts, "45000 ¥", "Vehicle price should render numeric nuyen");
                        assert.isFalse(
                            priceTexts.some((t) => t.includes("[object Object]")),
                            "Search results must never display [object Object]"
                        );
                    } finally {
                        shouter.searchableItems = prevSearchable;
                    }
                });
            });
        },
        { displayName: "SR5 Marketplace: MarketShouter Stability" }
    );
}
