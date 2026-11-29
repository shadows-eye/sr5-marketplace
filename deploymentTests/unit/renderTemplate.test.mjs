import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourceDirs = ["scripts", "sheets", "models", "utils", "tests"];

function collectSourceFiles(dirPath) {
    if (!fs.existsSync(dirPath)) return [];
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            files.push(...collectSourceFiles(fullPath));
        } else if (entry.isFile() && /\.(mjs|js)$/.test(entry.name)) {
            files.push(fullPath);
        }
    }
    return files;
}

test("all module scripts use namespaced foundry.applications.handlebars.renderTemplate instead of bare global renderTemplate", () => {
    const violations = [];

    for (const relDir of sourceDirs) {
        const files = collectSourceFiles(path.join(repoRoot, relDir));
        for (const filePath of files) {
            const relPath = path.relative(repoRoot, filePath);
            const lines = fs.readFileSync(filePath, "utf8").split("\n");
            lines.forEach((line, index) => {
                const stripped = line.replace(/\/\/.*$/, "");
                if (/(^|[^.\w$])renderTemplate\s*\(/.test(stripped)) {
                    violations.push(`${relPath}:${index + 1}: bare renderTemplate( call -> ${line.trim()}`);
                }
                if (/globalThis\.renderTemplate/.test(stripped)) {
                    violations.push(`${relPath}:${index + 1}: globalThis.renderTemplate fallback -> ${line.trim()}`);
                }
            });
        }
    }

    assert.deepEqual(violations, [], `Found deprecated renderTemplate references:\n${violations.join("\n")}`);
});

test("SR5CreateActorApp._buildArchetypeCharacter uses namespaced foundry.applications.handlebars.renderTemplate without touching global renderTemplate", async () => {
    const templateCalls = [];
    const globalCalls = [];

    class FakeAppBase {
        constructor(options = {}) { this.options = options; }
        static get DEFAULT_OPTIONS() { return { actions: {}, classes: [], window: {} }; }
        async close() {}
    }

    globalThis.foundry = {
        applications: {
            api: {
                ApplicationV2: FakeAppBase,
                HandlebarsApplicationMixin: (Base) => class extends Base {}
            },
            handlebars: {
                renderTemplate: async (tpl, data) => {
                    templateCalls.push({ tpl, data });
                    return `<rendered>${tpl}</rendered>`;
                }
            }
        },
        utils: {
            mergeObject: (a, b) => ({ ...a, ...b }),
            deepClone: (obj) => structuredClone(obj)
        }
    };
    globalThis.renderTemplate = async () => {
        globalCalls.push("called");
        throw new Error("Deprecated global renderTemplate called!");
    };
    globalThis.game = {
        i18n: { lang: "en", localize: (k) => k },
        settings: {
            get: (ns, key) => {
                if (key === "quickBuildWhisperGM") return true;
                if (key === "ImporterCompendiumOrder") return [];
                return "dark";
            },
            set: async () => {}
        },
        packs: [],
        users: [{ id: "gm1", isGM: true }],
        user: { id: "gm1", isGM: true },
        shadowrun5e: {
            CharacterImporter: {
                import: async () => [{
                    name: "Test NPC",
                    items: [],
                    update: async () => {},
                    sheet: { render: () => {} }
                }]
            }
        }
    };
    globalThis.ChatMessage = {
        getSpeaker: () => ({}),
        create: async () => ({})
    };

    const { SR5CreateActorApp } = await import("../../scripts/apps/SR5CreateActorApp.mjs");
    const app = new SR5CreateActorApp();
    app.selectedArchetype = "streetSamurai";
    app.selectedMetatype = "human";
    app.selectedLevel = 3;
    app.isNpc = true;

    const actor = await app._buildArchetypeCharacter("Test NPC");
    assert.ok(actor);
    assert.equal(globalCalls.length, 0, "Global renderTemplate must never be called");
    assert.deepEqual(
        templateCalls.map((c) => c.tpl),
        [
            "modules/sr5-marketplace/templates/apps/createActor/partials/character-description.html",
            "modules/sr5-marketplace/templates/apps/createActor/partials/character-chat-card.html"
        ]
    );
});
