/**
 * @fileoverview Quench unit tests for game.sr5marketplace.api.itemData
 */

export function registerItemDataBatch(quench) {
    quench.registerBatch(
        "sr5marketplace.api.itemData",
        function (context) {
            const { describe, it, assert, expect, before, after, beforeEach, afterEach } = context;

            describe("ItemData Service API Container", () => {
                it("is accessible via game.sr5marketplace.api.itemData", () => {
                    assert.isOk(game.sr5marketplace, "game.sr5marketplace should exist");
                    assert.isOk(game.sr5marketplace.api, "game.sr5marketplace.api should exist");
                    assert.isOk(game.sr5marketplace.api.itemData, "game.sr5marketplace.api.itemData should exist");
                });

                it("exposes expected item data query methods", () => {
                    const api = game.sr5marketplace.api.itemData;
                    assert.isFunction(api.getItems, "getItems should be a function");
                    assert.isFunction(api.invalidateCache, "invalidateCache should be a function");
                    assert.isFunction(api.buildIndex, "buildIndex should be a function");
                });
            });

            describe("Item Cache and Queries", () => {
                it("returns an array from getItems()", () => {
                    const api = game.sr5marketplace.api.itemData;
                    const items = api.getItems();
                    assert.isArray(items, "getItems should return an array of cached items");
                });

                it("handles invalidating cache safely", () => {
                    const api = game.sr5marketplace.api.itemData;
                    assert.doesNotThrow(() => {
                        api.invalidateCache();
                    }, "Invalidating cache should execute cleanly");
                });
            });

            describe("Item Categorization and Types", () => {
                it("includes ammo category in global categorized items", async () => {
                    const api = game.sr5marketplace.api.itemData;
                    const categorizedAll = await api.fetchGlobalItems("all");
                    assert.isOk(categorizedAll, "Categorized items should be returned");
                    assert.property(categorizedAll, "ammo", "ammo category should exist on categorized items");
                    assert.isArray(categorizedAll.ammo.items, "ammo items should be an array");
                    assert.isString(categorizedAll.ammo.label, "ammo category should have a label");
                });

                it("normalizes mount_point without mutating sealed compendium index entries", async () => {
                    const api = game.sr5marketplace.api.itemData;
                    const ServiceClass = api.constructor;
                    const isolated = new ServiceClass();

                    const sealedSystem = Object.seal({
                        type: "weapon",
                        mod_weapon: Object.seal({ mount_point: "top" })
                    });
                    const sealedEntry = Object.seal({
                        _id: "sealedMod0000001",
                        name: "Sealed Smartlink Test Mod",
                        type: "modification",
                        uuid: "Compendium.test.sealed-mods.Item.sealedMod0000001",
                        system: sealedSystem
                    });

                    const existingItemPack = game.packs.find(
                        (p) => p.metadata.type === "Item" && p.visible
                    );
                    const collectionId = existingItemPack?.collection || "test.sealed-mods";
                    const fakePack = {
                        collection: collectionId,
                        metadata: { type: "Item" },
                        visible: true,
                        getIndex: async () => [sealedEntry]
                    };

                    const originalFilter = game.packs.filter.bind(game.packs);
                    try {
                        game.packs.filter = (fn) => [fakePack].filter(fn);
                        const built = await isolated.buildIndex();
                        const matched = built.find((i) => i._id === "sealedMod0000001");
                        assert.isOk(matched, "Sealed modification entry should be indexed");
                        assert.equal(matched.system.mount_point, "top", "mount_point should be normalized on cloned system");
                        assert.notStrictEqual(matched, sealedEntry, "Indexed entry should be cloned");
                        assert.notStrictEqual(matched.system, sealedSystem, "Indexed entry.system should be cloned");
                        assert.isFalse("mount_point" in sealedSystem, "Original sealed system object must remain untouched");
                    } finally {
                        game.packs.filter = originalFilter;
                    }
                });
            });
        },
        { displayName: "SR5 Marketplace: ItemData Service API" }
    );
}
