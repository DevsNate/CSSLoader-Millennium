-- Steam's class names since its module build (Steam beta November 2026, stable
-- December 2026). Valve renamed nearly every class, and DeckThemes' translations
-- (engine/classes.lua) end at the old names. Millennium keeps a map from the old
-- names to the new ones and rewrites its own themes with it; this is a Lua port
-- of that rewrite (Millennium's src/engine/theme_class_remapper.cc), applied to
-- theme CSS after DeckThemes' translations. The table is Millennium's
-- src/class_maps/<build>.json, bundled as engine/classmap_data.lua
-- (scripts/class-map.mjs makes it). MIT, Copyright (c) 2026 Project Millennium.

local fs = require("fs")
local json = require("json")
local logger = require("logger")
local paths = require("engine.paths")

local M = {}

local byte, sub, find, lower, concat = string.byte, string.sub, string.find, string.lower, table.concat

local table_map, table_multi, table_names = nil, nil, nil
local active = false

-- Readable names Millennium leaves alone: they are on too many elements.
local UNEXPANDED = { gpfocus = true, gpfocuswithin = true, Focusable = true, Panel = true }
local CONTAINER_AT_RULES = {
    media = true, supports = true, layer = true, container = true, document = true,
    ["-moz-document"] = true, scope = true, starting_style = true, ["starting-style"] = true,
}

local function is_class_start(b)
    return b == 45 or b == 95 or (b >= 97 and b <= 122) or (b >= 65 and b <= 90)
end

local function is_class_char(b)
    return b ~= nil and (is_class_start(b) or (b >= 48 and b <= 57))
end

-- Old class names are 21 to 23 characters of hash.
local function is_stable_hash_shape(token)
    local length = #token
    if length < 21 or length > 23 then
        return false
    end
    local marker, uppercase = false, 0
    for index = 1, length do
        local b = byte(token, index)
        if not is_class_char(b) then
            return false
        end
        if (b >= 48 and b <= 57) or b == 95 or b == 45 then
            marker = true
        end
        if b >= 65 and b <= 90 then
            uppercase = uppercase + 1
        end
    end
    if marker then
        return true
    end
    return not find(token, "CustomCSS", 1, true) and uppercase * 10 >= length * 3
end

local function is_valid_identifier(token)
    if type(token) ~= "string" or token == "" then
        return false
    end
    local first, second = byte(token, 1), byte(token, 2)
    if first == 45 then
        return second ~= nil and (second == 45 or second == 95 or (second >= 97 and second <= 122) or (second >= 65 and second <= 90))
    end
    return first == 95 or (first >= 97 and first <= 122) or (first >= 65 and first <= 90)
end

-- Positions are 1-based; each skip returns the index after what it skipped.
local function skip_string(text, index)
    local quote = byte(text, index)
    local j = index + 1
    local length = #text
    while j <= length and byte(text, j) ~= quote do
        j = j + (byte(text, j) == 92 and 2 or 1)
    end
    return math.min(j + 1, length + 1)
end

local function skip_comment(text, index)
    local _, stop = find(text, "*/", index + 2, true)
    return stop and stop + 1 or #text + 1
end

local function skip_url(text, index)
    local length = #text
    local j = index + 4
    while j <= length and find(sub(text, j, j), "^%s") do
        j = j + 1
    end
    local b = byte(text, j)
    if b == 34 or b == 39 then
        return index + 4
    end
    while j <= length and byte(text, j) ~= 41 do
        j = j + (byte(text, j) == 92 and 2 or 1)
    end
    return math.min(j + 1, length + 1)
end

local function starts_with_url(text, index)
    if index + 3 > #text then
        return false
    end
    local before = byte(text, index - 1)
    if before and (is_class_char(before)) then
        return false
    end
    return lower(sub(text, index, index + 2)) == "url" and byte(text, index + 3) == 40
end

local function trim(text)
    return (string.gsub(text, "^%s*(.-)%s*$", "%1"))
end

local function at_rule_name(prelude)
    local name = string.match(trim(prelude), "^@([%w%-]*)")
    return name and lower(name) or ""
end

local function is_animation_property(property)
    return property == "animation" or property == "animation-name"
        or property == "-webkit-animation" or property == "-webkit-animation-name"
end

local function is_custom_property_opening(prelude)
    prelude = trim(prelude)
    if sub(prelude, 1, 2) ~= "--" or #prelude < 3 then
        return false
    end
    local colon = find(prelude, ":", 1, true)
    return colon ~= nil and trim(sub(prelude, colon + 1)) == ""
end

local function join_members(members)
    if #members == 0 then
        return nil
    end
    if #members == 1 then
        return members[1]
    end
    return ":is(" .. concat(members, ",") .. ")"
end

local function expand_multi(token)
    local classes = table_multi[token]
    if type(classes) ~= "table" then
        return nil
    end
    local members = {}
    for _, class in ipairs(classes) do
        if is_valid_identifier(class) then
            members[#members + 1] = "." .. class
        end
    end
    return join_members(members)
end

-- Millennium keeps the readable name only while Steam still uses it; this port
-- can't scan Steam's UI cheaply, so it always keeps it. It matches nothing extra.
local function expand_name(token)
    if UNEXPANDED[token] then
        return nil
    end
    local classes = table_names[token]
    if type(classes) ~= "table" then
        return nil
    end
    local members = { "." .. token }
    for _, class in ipairs(classes) do
        if is_valid_identifier(class) then
            members[#members + 1] = "." .. class
        end
    end
    if #members == 1 then
        return nil
    end
    return join_members(members)
end

local function rewrite_animation_names(text)
    return (string.gsub(text, "[%w_%-]+", function(token)
        if not is_stable_hash_shape(token) then
            return nil
        end
        return table_map[token]
    end))
end

-- [class*="old"] and the like: the attribute's value, when it is a whole old name.
local function rewrite_attribute(attribute)
    return (string.gsub(attribute, '^(%[%s*class%s*[%*%^|~$]?=%s*)(["\']?)([_%w%-]+)(["\']?%s*[iIsS]?%s*%])$', function(head, open, value, tail)
        local mapped = table_map[value]
        if mapped and is_valid_identifier(mapped) then
            return head .. open .. mapped .. tail
        end
        return nil
    end))
end

local function rewrite_selector(selector)
    local out = {}
    local length = #selector
    local index = 1
    while index <= length do
        local b = byte(selector, index)
        if b == 92 then
            out[#out + 1] = sub(selector, index, index + 1)
            index = index + 2
        elseif b == 47 and byte(selector, index + 1) == 42 then
            local stop = skip_comment(selector, index)
            out[#out + 1] = sub(selector, index, stop - 1)
            index = stop
        elseif b == 34 or b == 39 then
            local stop = skip_string(selector, index)
            out[#out + 1] = sub(selector, index, stop - 1)
            index = stop
        elseif b == 91 then
            local j = index + 1
            while j <= length and byte(selector, j) ~= 93 do
                local c = byte(selector, j)
                j = (c == 34 or c == 39) and skip_string(selector, j) or j + 1
            end
            local stop = math.min(j + 1, length + 1)
            out[#out + 1] = rewrite_attribute(sub(selector, index, stop - 1))
            index = stop
        elseif b == 46 and index < length and is_class_start(byte(selector, index + 1)) then
            local j = index + 1
            while j <= length and is_class_char(byte(selector, j)) do
                j = j + 1
            end
            local token = sub(selector, index + 1, j - 1)
            local mapped = table_map[token]
            if mapped and is_valid_identifier(mapped) then
                out[#out + 1] = "." .. mapped
            else
                local tied = expand_multi(token)
                if tied then
                    out[#out + 1] = tied
                elseif is_stable_hash_shape(token) then
                    out[#out + 1] = "." .. token
                else
                    out[#out + 1] = expand_name(token) or ("." .. token)
                end
            end
            index = j
        else
            out[#out + 1] = sub(selector, index, index)
            index = index + 1
        end
    end
    return concat(out)
end

local ROOT, RULES, DECLARATIONS, OPAQUE = 1, 2, 3, 4

-- Rewrites selectors and animation names; values, strings, comments and url()
-- stay as they are.
local function rewrite(css)
    local out = {}
    local stack = { ROOT }
    local length = #css
    local flushed, prelude_start, index = 1, 1, 1

    local function rewrite_declaration(first, stop)
        local declaration = sub(css, first, stop - 1)
        local colon = find(declaration, ":", 1, true)
        if not colon or not is_animation_property(lower(trim(sub(declaration, 1, colon - 1)))) then
            return
        end
        out[#out + 1] = sub(css, flushed, first + colon - 1)
        out[#out + 1] = rewrite_animation_names(sub(declaration, colon + 1))
        flushed = stop
    end

    while index <= length do
        local b = byte(css, index)
        if b == 47 and byte(css, index + 1) == 42 then
            index = skip_comment(css, index)
        elseif b == 34 or b == 39 then
            index = skip_string(css, index)
        elseif b == 92 then
            index = index + 2
        elseif (b == 117 or b == 85) and starts_with_url(css, index) then
            index = skip_url(css, index)
        elseif b == 59 then
            if stack[#stack] == DECLARATIONS then
                rewrite_declaration(prelude_start, index)
            end
            prelude_start = index + 1
            index = index + 1
        elseif b == 123 then
            local prelude = sub(css, prelude_start, index - 1)
            local context = stack[#stack]
            local nested = OPAQUE
            if context == OPAQUE or (context == DECLARATIONS and is_custom_property_opening(prelude)) then
                nested = OPAQUE
            else
                local at_rule = at_rule_name(prelude)
                if at_rule ~= "" then
                    if sub(at_rule, -9) == "keyframes" then
                        out[#out + 1] = sub(css, flushed, prelude_start - 1)
                        out[#out + 1] = rewrite_animation_names(prelude)
                        flushed = index
                        nested = OPAQUE
                    elseif CONTAINER_AT_RULES[at_rule] then
                        nested = context == DECLARATIONS and DECLARATIONS or RULES
                    end
                else
                    out[#out + 1] = sub(css, flushed, prelude_start - 1)
                    out[#out + 1] = rewrite_selector(prelude)
                    flushed = index
                    nested = DECLARATIONS
                end
            end
            stack[#stack + 1] = nested
            prelude_start = index + 1
            index = index + 1
        elseif b == 125 then
            if stack[#stack] == DECLARATIONS then
                rewrite_declaration(prelude_start, index)
            end
            if #stack > 1 then
                stack[#stack] = nil
            end
            prelude_start = index + 1
            index = index + 1
        else
            index = index + 1
        end
    end
    out[#out + 1] = sub(css, flushed)
    return concat(out)
end

-- Steam's module build has no sp.js; its code is in chunk~<hex>.js files.
local function steam_uses_module_build()
    local steamui = fs.join(paths.STEAM_PATH, "steamui")
    return fs.is_directory(steamui) and not fs.exists(fs.join(steamui, "sp.js"))
end

-- Loads the bundled table when Steam needs it. Only once: it doesn't change
-- while Steam runs.
function M.load(data)
    if table_map then
        return active
    end
    active = false
    if not data and not steam_uses_module_build() then
        table_map, table_multi, table_names = {}, {}, {}
        return false
    end
    local ok, parsed = pcall(json.decode, data or require("engine.classmap_data"))
    if not ok or type(parsed) ~= "table" or type(parsed.map) ~= "table" then
        logger:warn("Could not read the bundled class map: " .. tostring(parsed))
        table_map, table_multi, table_names = {}, {}, {}
        return false
    end
    table_map = parsed.map
    table_multi = type(parsed.multi) == "table" and parsed.multi or {}
    table_names = type(parsed.names) == "table" and parsed.names or {}
    active = true
    logger:info("Steam uses its new class names; themes are translated with class map build " .. tostring(parsed.build))
    return true
end

function M.active()
    return active
end

function M.rewrite(css)
    if not active then
        return css
    end
    return rewrite(css)
end

-- For the checks.
function M.reset()
    table_map, table_multi, table_names, active = nil, nil, nil, false
end

return M
