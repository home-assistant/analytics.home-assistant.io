const calculate = require("./src/tools/calculate");
const colors = require("./src/tools/colors");
const dataTable = require("./src/tools/data_table");
const friendlyNames = require("./src/tools/friendly_names");
const historyFiltering = require("./src/tools/history_filter");
const versionTools = require("./src/tools/versions");
const { COUNTRY_POPULATION } = require("./src/tools/population");

// Countries with a smaller population are still shown on the map, but they are
// not allowed to define the upper end of the color scale, a handful of
// installations in a micro state would otherwise flatten the rest of the map.
const MIN_POPULATION_FOR_SCALE = 100000;

// Build the data for the installation map. The color of a country is based on
// the number of installations relative to its population, absolute numbers
// mostly reflect how many people live in a country.
const mapData = (countries) => {
  const values = {};
  let scaleMax = 0;

  for (const [country, installations] of Object.entries(countries || {})) {
    const population = COUNTRY_POPULATION[country];
    if (!population) {
      // Unknown or uninhabited, there is nothing to relate the value to.
      continue;
    }

    const perMillion = Math.round((1000000 * (installations || 0)) / population);
    values[country] = { installations: installations || 0, perMillion };

    if (population >= MIN_POPULATION_FOR_SCALE && perMillion > scaleMax) {
      scaleMax = perMillion;
    }
  }

  return {
    data: {
      installations: { format: "{0} Installations", thousandSeparator: "," },
      perMillion: {
        format: "{0} Installations per million inhabitants",
        thousandSeparator: ",",
        thresholdMax: scaleMax || undefined,
      },
    },
    applyData: "perMillion",
    values,
  };
};

module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/_static": "static" });
  eleventyConfig.addPassthroughCopy("src/_redirects");
  eleventyConfig.addPassthroughCopy({
    "../node_modules/svgmap/dist/svgMap.min.css": "static/svgMap.min.css",
    "../node_modules/svgmap/dist/svgMap.min.js": "static/svgMap.min.js",
    "../node_modules/chart.js/dist/chart.umd.js": "static/chart.umd.js",
    "../node_modules/chartjs-adapter-date-fns/dist/chartjs-adapter-date-fns.bundle.min.js":
      "static/chartjs-adapter-date-fns.bundle.min.js",
    "../node_modules/svg-pan-zoom/dist/svg-pan-zoom.min.js":
      "static/svg-pan-zoom.min.js",
  });

  eleventyConfig.addFilter("historyFiltering", (history) =>
    historyFiltering(history)
  );
  eleventyConfig.addFilter("countriesForMap", (base) =>
    JSON.stringify(mapData(base))
  );
  eleventyConfig.addFilter("calculatePercentage", (total, part, decimal) =>
    calculate.percentage(total, part, decimal)
  );
  eleventyConfig.addFilter("formatNumber", (value) =>
    Intl.NumberFormat().format(value)
  );
  eleventyConfig.addFilter("keys", (data) => Object.keys(data));
  eleventyConfig.addFilter("values", (data) => Object.values(data));

  eleventyConfig.addFilter("randomColor", (input) => colors.getColor(input));
  eleventyConfig.addFilter("randomColors", (input) =>
    JSON.stringify(input.map((entry) => colors.getColor(entry)))
  );

  eleventyConfig.addFilter("versionSummary", (data) =>
    versionTools.sortedVersions(data, true)
  );

  eleventyConfig.addFilter("osVersionSummary", (data) =>
    versionTools.sortedVersions(data)
  );

  eleventyConfig.addFilter("sortBoards", (value) => {
    const data = { data: [], labels: [], backgroundColor: [] };

    for (const key of Object.keys(value).sort()) {
      const friendlyName = friendlyNames.HaOsBoard[key];
      if (friendlyName) {
        data.labels.push(friendlyName);
        data.data.push(value[key]);
        data.backgroundColor.push(colors.getColor(friendlyName));
      }
    }

    return data;
  });

  eleventyConfig.addFilter("mergeInstallationHistory", (history) => {
    const data = { total: [], os: [], core: [], supervised: [], container: [] };

    for (const entry of historyFiltering(history)) {
      data.total.push({ x: entry.timestamp, y: entry.active_installations });
      data.os.push({ x: entry.timestamp, y: entry.installation_types.os });
      data.core.push({ x: entry.timestamp, y: entry.installation_types.core });
      data.supervised.push({
        x: entry.timestamp,
        y: entry.installation_types.supervised,
      });
      data.container.push({
        x: entry.timestamp,
        y: entry.installation_types.container,
      });
    }

    return JSON.stringify([
      dataTable.DataPoint({ data: data.total, label: "Total" }),
      dataTable.DataPoint({ data: data.os, label: "Operating System" }),
      dataTable.DataPoint({ data: data.container, label: "Container" }),
      dataTable.DataPoint({ data: data.core, label: "Core" }),
      dataTable.DataPoint({ data: data.supervised, label: "Supervised" }),
    ]);
  });

  eleventyConfig.addFilter("mergeVersionHistory", (history) => {
    const allVersions = new Set();
    const versionHistoryData = historyFiltering(history);

    for (const entry of versionHistoryData) {
      for (const version of Object.keys(entry.versions)) {
        allVersions.add(version);
      }
    }

    const versionsOrdered = Array.from(allVersions).sort((a, b) => {
      const mainVersionCmp =
        parseInt(b.split(".")[0]) - parseInt(a.split(".")[0]);
      if (mainVersionCmp !== 0) {
        return mainVersionCmp;
      }
      return parseInt(b.split(".")[1]) - parseInt(a.split(".")[1]);
    });

    const versions = {};

    for (const entry of versionHistoryData) {
      for (const version of versionsOrdered) {
        if (entry.versions[version] || 0 > 100) {
          if (!versions[version]) {
            versions[version] = [];
          }
          versions[version].push({
            x: Number(entry.timestamp),
            y: entry.versions[version] || 0,
          });
        }
      }
    }

    return JSON.stringify(
      Object.keys(versions).map((version) =>
        dataTable.DataPoint({ data: versions[version], label: version })
      )
    );
  });

  const sortIntegrations = (integrations, integration_details) =>
    dataTable.SortTableData(
      Object.keys(integration_details)
        .filter(
          (domain) =>
            ["integration", "hub", "device", "helper", "service"].includes(
              integration_details[domain].integration_type
            )
        )
        .map((domain) => ({
          domain,
          name: integration_details[domain].title,
          installations: integrations[domain] || 0,
        }))
    );

  eleventyConfig.addFilter("sortIntegrations", sortIntegrations);

  // Ranks the month-ago snapshot over the same rows as the table, so a
  // position only changes when the ranking did.
  eleventyConfig.addFilter(
    "compareIntegrations",
    (entries, month_ago, integration_details) =>
      dataTable.CompareTableData(
        entries,
        sortIntegrations(month_ago.integrations, integration_details)
      )
  );

  eleventyConfig.addFilter("percentChange", (current, previous) =>
    ((100 * (current - previous)) / previous).toFixed(1)
  );

  eleventyConfig.addFilter("formatDate", (timestamp) =>
    new Date(Number(timestamp)).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    })
  );

  eleventyConfig.addFilter("sortAddons", (addons, addons_details) =>
    dataTable.SortTableData(
      Object.keys(addons_details).map((slug) => ({
        slug,
        name: addons_details[slug].name,
        icon: addons_details[slug].icon,
        documentation: addons_details[slug].documentation,
        installations: addons[slug]?.total || 0,
      }))
    )
  );

  return {
    dir: {
      input: "src",
      output: "dist",
      layouts: "_layouts",
      data: "_data",
      htmlTemplateEngine: "liquid",
    },
  };
};
