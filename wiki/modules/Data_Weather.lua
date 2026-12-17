-- Module:Data/Weather
-- Display data for Midrath's weather presets, read by Module:MidrathSky and
-- handed to Gadget-MidrathSky, which predicts which preset is active.
--
-- Keys of `types` are the game's native preset ids (<tier>.<index>) and must
-- not be renamed: the gadget's chooser returns these ids. Adding or removing
-- a preset also needs the gadget's KEY_COUNTS updated (game build 2026-09-24).
--
-- icon: a Lucide icon name baked into Gadget-MidrathSky (sun, wind, cloud-sun,
--   cloudy, cloud-sun-rain, cloud-rain-wind, cloud-lightning).
-- preset: the game's raw sky parameters, kept for reference only.
-- effects[].when: "during" the weather, or "after" it ends. chance: 0-1.
return {
    title = "Weatherways",
    intro = "Midrath's skies turn on a fixed wheel, the same for every Envoy. Most hours run from fair to foul and back again, and a few of those turns leave something behind.",

    tiers = {
        clear    = { name = "Fair",      order = 1 },
        light    = { name = "Unsettled", order = 2 },
        moderate = { name = "Blustery",  order = 3 },
        heavy    = { name = "Stormy",    order = 4 },
    },

    types = {
        ["clear.0"] = {
            icon = "sun",
            name = "Clear Skies",
            epithet = "Mora's open hand",
            blurb = "Still air and not a cloud over Midrath. Good light for travel and for spotting what hides in the grass.",
            preset = { overcast = 0, wind = 0, rain = 0, lightning = 0 },
            effects = {},
        },
        ["light.0"] = {
            icon = "wind",
            name = "Fresh Breeze",
            epithet = "Alca stirring",
            blurb = "Clear skies with a steady wind through the trees. The fair spell is ending.",
            preset = { overcast = 0, wind = 0.60000002, rain = 0, lightning = 0 },
            effects = {},
        },
        ["light.1"] = {
            icon = "cloud-sun",
            name = "Thin Cloud",
            epithet = "A veil over the sun",
            blurb = "A faint haze and a light breeze. The sky is turning, slowly.",
            preset = { overcast = 0.1, wind = 0.30000001, rain = 0, lightning = 0 },
            effects = {},
        },
        ["moderate.0"] = {
            icon = "wind",
            name = "Gale",
            epithet = "The wind's full voice",
            blurb = "Hard, dry wind under a nearly clear sky. No rain comes of it.",
            preset = { overcast = 0.1, wind = 1, rain = 0, lightning = 0 },
            effects = {},
        },
        ["moderate.1"] = {
            icon = "cloudy",
            name = "Gathering Grey",
            epithet = "Clouds massing",
            blurb = "Half the sky is cloud and the wind is up. Rain is close but not falling.",
            preset = { overcast = 0.5, wind = 0.60000002, rain = 0, lightning = 0 },
            effects = {},
        },
        ["moderate.2"] = {
            icon = "cloud-sun-rain",
            name = "Passing Showers",
            epithet = "Rain with light behind it",
            blurb = "Steady rain under broken cloud. When it clears, a rainbow may follow.",
            preset = { overcast = 0.5, wind = 0.60000002, rain = 1, lightning = 0 },
            effects = {
                { id = "post_rain", when = "after" },
                { id = "rainbow", when = "after", chance = 0.2 },
            },
        },
        ["heavy.0"] = {
            icon = "cloud-rain-wind",
            name = "Downpour",
            epithet = "Midrath drowned",
            blurb = "A full grey sky, driving rain and wind. Take shelter, or press on soaked.",
            preset = { overcast = 1, wind = 1, rain = 1, lightning = 0 },
            effects = {
                { id = "post_rain", when = "after" },
            },
        },
        ["heavy.1"] = {
            icon = "cloud-lightning",
            name = "Thunderstorm",
            epithet = "Lightning reigns",
            blurb = "Downpour with lightning crossing the sky. A Voltaic caster's hour.",
            preset = { overcast = 1, wind = 1, rain = 1, lightning = 1 },
            effects = {
                { id = "lightning", when = "during" },
                { id = "post_rain", when = "after" },
            },
        },
    },

    effects = {
        lightning = {
            name = "Lightning Storm",
        },
        post_rain = {
            name = "After the Rain",
        },
        rainbow = {
            name = "Rainbow",
        },
        fog = {
            name = "Fog",
        },
    },
    
    weatherways = {
    	clear = "Clear", overcast = "Overcast", wind = "Wind", rain = "Rain", lightning = "Lightning"
    }
}