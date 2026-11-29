/**
 * @services Holds all services in a folder namespaced imported.
 * @example services.basketService
 */
import * as services from '../services/_module.mjs';
export const registerBasicHelpers = () => {
    Handlebars.registerHelper('hasItemType', function (type, options) {
        const itemData = new services.ItemDataServices();
        if (itemData.itemsByType[type] && itemData.itemsByType[type].length > 0) {
            console.log(`Type found: ${type}`);
            return options.fn(this);
        }
        console.log(`Type not found: ${type}`);
        return options.inverse(this);
    });
    Handlebars.registerHelper('capitalize', function (string) {
        if (typeof string !== 'string' || !string) return '';
        return string.charAt(0).toUpperCase() + string.slice(1);
    });
    Handlebars.registerHelper('hasKeys', function (obj, options) {
        if (obj && Object.keys(obj).length > 0) {
            return options.fn(this);
        }
        return options.inverse(this);
    });
    // Add other helpers here if needed  
    Handlebars.registerHelper('for', function (from, to, options) {
        let accum = '';
        for (let i = from; i < to; i += 1) {
            accum += options.fn(i);
        }

        return accum;
    });
    Handlebars.registerHelper('getTechnologyCost', function (item) {
        return services.systemDataModel.getCost(item);
    });
    Handlebars.registerHelper('getKarma', function (item) {
        return services.systemDataModel.getKarma(item) || item?.flags?.["sr5-marketplace"]?.karma || 0;
    });

    Handlebars.registerHelper('getAvailability', function (item) {
        return services.systemDataModel.getAvailability(item) || "Unknown";
    });

    Handlebars.registerHelper('getEssence', function (item) {
        return services.systemDataModel.getEssence(item);
    });
    Handlebars.registerHelper('getField', function (item, field) {
        return item?.system?.[field] || "";
    });
    Handlebars.registerHelper('range', function (min, max, block) {
        let accum = '';
        for (let i = min; i <= max; i++) {
            accum += block.fn(i);
        }
        return accum;
    });
    Handlebars.registerHelper('hasprop', function (obj, prop, options) {
        if (obj.hasOwnProperty(prop)) {
            return options.fn(this);
        } else return options.inverse(this);
    });
    Handlebars.registerHelper('ifin', function (val, arr, options) {
        if (arr.includes(val)) return options.fn(this);
        else return options.inverse(this);
    });
    // if greater than
    Handlebars.registerHelper('ifgt', function (v1, v2, options) {
        if (v1 > v2) return options.fn(this);
        else return options.inverse(this);
    });
    // if less than
    Handlebars.registerHelper('iflt', function (v1, v2, options) {
        if (v1 < v2) return options.fn(this);
        else return options.inverse(this);
    });
    // if less than or equal
    Handlebars.registerHelper('iflte', function (v1, v2, options) {
        if (v1 <= v2) return options.fn(this);
        else return options.inverse(this);
    });
    // if not equal
    Handlebars.registerHelper('ifne', function (v1, v2, options) {
        if (v1 !== v2) return options.fn(this);
        else return options.inverse(this);
    });
    // if equal
    Handlebars.registerHelper('ife', function (v1, v2, options) {
        if (v1 === v2) return options.fn(this);
        else return options.inverse(this);
    });
    // if then
    Handlebars.registerHelper('ift', function (v1, v2) {
        if (v1) return v2;
    });

    Handlebars.registerHelper('sum', function (v1, v2) {
        return v1 + v2;
    });
    Handlebars.registerHelper('multiply', function (v1, v2) {
        return (Number(v1) || 0) * (Number(v2) || 0);
    });
    Handlebars.registerHelper('range', function (from, to, options) {
        let accum = '';
        for (let i = from; i < to; i++) {
            accum += options.fn(i);
        }
        return accum;
    });
    Handlebars.registerHelper('ifeq', function (a, b, options) {
        if (a === b) {
            return options.fn(this);
        }
        return options.inverse(this);
    });
    Handlebars.registerHelper('toLowerCase', function (str) {
        return str ? str.toLowerCase() : '';
    });
    Handlebars.registerHelper('eq', function (a, b) {
        return a === b;
    });
    Handlebars.registerHelper('neq', function (a, b) {
        return a !== b;
    });
    Handlebars.registerHelper('ge', function (a, b) {
        return a >= b;
    });
    Handlebars.registerHelper('gt', function (a, b) {
        return a > b;
    });
    Handlebars.registerHelper('le', function (a, b) {
        return a <= b;
    });
    Handlebars.registerHelper('lt', function (a, b) {
        return a < b;
    });
    // Register a Handlebars helper called 'capitalizeFirst'
    Handlebars.registerHelper('capitalizeFirst', function (string) {
        if (typeof string !== 'string' || !string) return '';
        return string.charAt(0).toUpperCase() + string.slice(1);
    });

    Handlebars.registerHelper('isIdIn', function (selected, value) {
        if (!Array.isArray(selected)) return false;
        return selected.some(item => {
            if (item && typeof item === 'object') {
                return item.id === value || item.value === value;
            }
            return item === value;
        });
    });

    Handlebars.registerHelper("jsonParse", function (jsonString) {
        try {
            return JSON.parse(jsonString);
        } catch (e) {
            console.error("Failed to parse JSON string in Handlebars:", jsonString);
            return {}; // Return an empty object on failure
        }
    });
    Handlebars.registerHelper("isModifierActive", function (label, modifiersArray) {
        if (!Array.isArray(modifiersArray)) return false;
        return modifiersArray.some(mod => mod.label === label);
    });
    Handlebars.registerHelper('loc', function (key, options) {
        // 'options.hash' contains all the key=value pairs from the helper call (e.g., rolls=totalRolls)
        return game.i18n.format(key, options.hash);
    });
    Handlebars.registerHelper('formatNumber', function (num) {
        if (num !== null && typeof num === 'object') {
            num = services.systemDataModel.extractModifiableNumber(num, 0);
        }
        const val = Number(num);
        if (Number.isNaN(val)) return (num !== null && typeof num === 'object') ? "" : (num ?? "");
        if (val >= 1000) {
            const divided = val / 1000;
            return (divided % 1 === 0 ? divided : divided.toFixed(1).replace(/\.0$/, "")) + "k";
        }
        return val;
    });
    Handlebars.registerHelper('statVal', function (statObj) {
        if (statObj === undefined || statObj === null) return 0;
        if (typeof statObj !== 'object') return statObj;
        return services.systemDataModel.extractModifiableNumber(statObj, 0);
    });
    Handlebars.registerHelper('formatAvail', function (avail) {
        return services.systemDataModel.extractAvailabilityString(avail, "");
    });
    Handlebars.registerHelper('formatVal', function (val) {
        if (val === undefined || val === null) return "";
        if (typeof val === 'object') {
            if ("value" in val || "base" in val) {
                return services.systemDataModel.extractModifiableNumber(val, "");
            }
            return "";
        }
        return val;
    });
};