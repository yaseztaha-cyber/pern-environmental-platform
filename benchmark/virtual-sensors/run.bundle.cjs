var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../benchmark/virtual-sensors/run.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));

// src/lib/ai-references.ts
var REFERENCES = [
  // ── Air Quality — standards & guidelines ──────────────────────────────────
  { id: "who-aqg-2021", kind: "guideline", authors: "World Health Organization", year: 2021, publisher: "WHO, Geneva", title: "WHO Global Air Quality Guidelines 2021", tags: ["air", "pm25", "pm10", "no2", "o3", "so2", "co"], url: "https://www.who.int/publications/i/item/9789240034228" },
  { id: "epa-naaqs", kind: "standard", authors: "US Environmental Protection Agency", year: 2024, publisher: "EPA, Washington DC", title: "National Ambient Air Quality Standards (NAAQS) \u2014 PM2.5, PM10, O\u2083, SO\u2082, NO\u2082, CO", tags: ["air", "pm25", "pm10", "o3", "so2", "no2", "co"], url: "https://www.epa.gov/criteria-air-pollutants/naaqs-table" },
  { id: "epa-aqi", kind: "guideline", authors: "US Environmental Protection Agency", year: 2024, publisher: "EPA-454/B-24-002", title: "Technical Assistance Document for the Reporting of Daily Air Quality \u2014 the Air Quality Index (AQI)", tags: ["air", "aqi", "pm25", "pm10", "no2", "o3", "so2", "co"], url: "https://www.airnow.gov/aqi/" },
  { id: "who-iaq-2010", kind: "guideline", authors: "World Health Organization Regional Office for Europe", year: 2010, publisher: "WHO, Copenhagen", title: "WHO Guidelines for Indoor Air Quality: Selected Pollutants (CO, NO\u2082, VOC, formaldehyde)", tags: ["indoor", "air", "voc", "co", "no2", "co2"] },
  { id: "ashrae-62", kind: "standard", authors: "ASHRAE", year: 2022, publisher: "ASHRAE, Atlanta", title: "ASHRAE Standard 62.1-2022 \u2014 Ventilation for Acceptable Indoor Air Quality", tags: ["indoor", "ventilation", "co2", "air"] },
  { id: "en16798", kind: "standard", authors: "CEN", year: 2019, publisher: "European Committee for Standardization", title: "EN 16798-1:2019 \u2014 Energy performance of buildings \u2014 Indoor environmental input parameters", tags: ["indoor", "co2", "thermal", "ventilation"] },
  { id: "egypt-law4", kind: "standard", authors: "Arab Republic of Egypt", year: 2009, publisher: "Egyptian Environmental Affairs Agency, Cairo", title: "Law No. 4 of 1994 for the Protection of the Environment (amended 9/2009) \u2014 ambient air quality limits", tags: ["air", "egypt", "standard"] },
  { id: "egypt-drinking-458", kind: "standard", authors: "Ministry of Health and Population, Egypt", year: 2007, publisher: "Decree 458/2007, Cairo", title: "Egyptian Standards for Drinking Water (Decree 458/2007)", tags: ["water", "egypt", "drinking"] },
  { id: "egypt-1048", kind: "standard", authors: "Egyptian Organization for Standardization", year: 2018, publisher: "EOS 1048/2018, Cairo", title: "Egyptian Standard 1048 \u2014 Drinking Water (2018 revision)", tags: ["water", "egypt", "drinking"] },
  { id: "osha-co", kind: "standard", authors: "US Occupational Safety and Health Administration", year: 1978, publisher: "OSHA 29 CFR 1910.1000", title: "OSHA Permissible Exposure Limits \u2014 Carbon Monoxide (50 ppm TWA)", tags: ["co", "occupational", "air"] },
  { id: "niosh-co", kind: "standard", authors: "CDC / National Institute for Occupational Safety and Health", year: 2019, publisher: "NIOSH Pocket Guide to Chemical Hazards", title: "NIOSH REL \u2014 Carbon Monoxide (35 ppm TWA, 200 ppm ceiling)", tags: ["co", "occupational", "air"] },
  { id: "osha-nh3", kind: "standard", authors: "US Occupational Safety and Health Administration", year: 1978, publisher: "OSHA 29 CFR 1910.1000", title: "OSHA PEL \u2014 Ammonia (50 ppm TWA)", tags: ["nh3", "occupational"] },
  { id: "niosh-nh3", kind: "standard", authors: "CDC / National Institute for Occupational Safety and Health", year: 2019, publisher: "NIOSH Pocket Guide to Chemical Hazards", title: "NIOSH REL \u2014 Ammonia (25 ppm TWA, 35 ppm STEL)", tags: ["nh3", "occupational"] },
  { id: "who-nh3", kind: "guideline", authors: "World Health Organization", year: 1986, publisher: "WHO Regional Office for Europe, Copenhagen", title: "WHO Air Quality Guidelines for Europe \u2014 Ammonia (200 \xB5g/m\xB3 community exposure)", tags: ["nh3", "air"] },
  // ── Air Quality — health-effects research ─────────────────────────────────
  { id: "dockery-1993", kind: "research", authors: "Dockery, D.W., Pope, C.A., Xu, X. et al.", year: 1993, publisher: "New England Journal of Medicine 329(24), 1753\u20131759", title: "An Association between Air Pollution and Mortality in Six U.S. Cities", tags: ["pm25", "health", "mortality", "air"] },
  { id: "pope-2002", kind: "research", authors: "Pope, C.A., Burnett, R.T., Thun, M.J. et al.", year: 2002, publisher: "JAMA 287(9), 1132\u20131141", title: "Lung Cancer, Cardiopulmonary Mortality, and Long-term Exposure to Fine Particulate Air Pollution", tags: ["pm25", "health", "mortality", "air"] },
  { id: "burnett-2018", kind: "research", authors: "Burnett, R.T., Chen, H., Szyszkowicz, M. et al.", year: 2018, publisher: "The Lancet Planetary Health 2(10), e451\u2013e462", title: "Global estimates of mortality associated with long-term exposure to outdoor fine particulate matter (GEMM model)", tags: ["pm25", "health", "mortality", "air"] },
  { id: "lelieveld-2019", kind: "research", authors: "Lelieveld, J., Klingm\xFCller, K., Pozzer, A. et al.", year: 2019, publisher: "The Lancet Planetary Health 3(7), e292\u2013e300", title: "Cardiovascular disease burden from ambient air pollution in Europe reassessed", tags: ["air", "health", "mortality"] },
  { id: "cohen-2017", kind: "research", authors: "Cohen, A.J., Brauer, M., Burnett, R. et al.", year: 2017, publisher: "The Lancet 389(10082), 1907\u20131918", title: "Estimates and 25-year trends of the global burden of disease attributable to ambient air pollution (GBD)", tags: ["air", "health", "pm25"] },
  { id: "allen-2016", kind: "research", authors: "Allen, J.G., MacNaughton, P., Satish, U. et al.", year: 2016, publisher: "Environmental Health Perspectives 124(6), 805\u2013812", title: "Associations of Cognitive Function Scores with Carbon Dioxide, Ventilation, and Volatile Organic Compound Exposures in Office Workers", tags: ["co2", "cognition", "indoor", "ventilation"] },
  { id: "satish-2012", kind: "research", authors: "Satish, U., Mendell, M.J., Shekhar, K. et al.", year: 2012, publisher: "Environmental Health Perspectives 120(12), 1671\u20131677", title: "Is CO\u2082 an Indoor Pollutant? Direct Effects of Low-to-Moderate CO\u2082 Concentrations on Human Decision-Making Performance", tags: ["co2", "cognition", "indoor"] },
  // ── Low-cost sensor networks ──────────────────────────────────────────────
  { id: "kumar-2015", kind: "research", authors: "Kumar, P., Morawska, L., Martani, C. et al.", year: 2015, publisher: "Environment International 75, 199\u2013205", title: "The rise of low-cost sensing for managing air pollution in cities", tags: ["sensor", "pm25", "air", "low-cost"] },
  { id: "sousan-2016", kind: "research", authors: "Sousan, S., Koehler, K., Thomas, G. et al.", year: 2016, publisher: "Journal of Occupational and Environmental Hygiene 13(5), 363\u2013373", title: "Inter-comparison of low-cost sensors for measuring the mass concentration of occupational aerosols (AQ-SPEC)", tags: ["sensor", "pm25", "calibration", "air"] },
  { id: "castell-2017", kind: "research", authors: "Castell, N., Dauge, F.R., Schneider, P. et al.", year: 2017, publisher: "Environment International 106, 234\u2013244", title: "Can commercial low-cost sensor platforms contribute to air quality monitoring and exposure estimates?", tags: ["sensor", "air", "networks"] },
  // ── Water quality ─────────────────────────────────────────────────────────
  { id: "who-drinking", kind: "guideline", authors: "World Health Organization", year: 2022, publisher: "WHO, Geneva (4th ed. + addendum)", title: "Guidelines for Drinking-water Quality", tags: ["water", "ph", "tds", "turbidity", "drinking"] },
  { id: "epa-do", kind: "standard", authors: "US Environmental Protection Agency", year: 2023, publisher: "EPA, Washington DC (CWA \xA7304(a))", title: "Ambient Water Quality Criteria \u2014 Dissolved Oxygen (\u2265 5\u20136 mg/L for aquatic life)", tags: ["water", "dO", "aquatic"] },
  { id: "nsf-wqi", kind: "method", authors: "Brown, R.M., McClelland, N.I., Deininger, R.A. & Tozer, R.G.", year: 1970, publisher: "Water & Sewage Works 117(10), 339\u2013343", title: "A Water Quality Index \u2014 Do We Dare? (NSF WQI)", tags: ["water", "wqi", "index"] },
  { id: "epa-swtr", kind: "standard", authors: "US Environmental Protection Agency", year: 1989, publisher: "40 CFR 141.71", title: "Surface Water Treatment Rule \u2014 turbidity performance standard (\u2264 0.5\u20131 NTU)", tags: ["water", "turbidity", "treatment"] },
  { id: "apha-standard", kind: "method", authors: "APHA, AWWA, WEF", year: 2023, publisher: "American Public Health Association, Washington DC", title: "Standard Methods for the Examination of Water and Wastewater (24th ed.)", tags: ["water", "laboratory", "method"] },
  { id: "stumm-1996", kind: "research", authors: "Stumm, W. & Morgan, J.J.", year: 1996, publisher: "Wiley, New York (3rd ed.)", title: "Aquatic Chemistry: Chemical Equilibria and Rates in Natural Waters", tags: ["water", "ph", "carbonate", "chemistry"] },
  { id: "emerson-1975", kind: "research", authors: "Emerson, K., Russo, R.C., Lund, R.E. & Thurston, R.V.", year: 1975, publisher: "Journal of the Fisheries Research Board of Canada 32(12), 2379\u20132383", title: "Aqueous ammonia equilibrium calculations \u2014 effect of pH and temperature", tags: ["water", "nh3", "aquaculture"] },
  // ── Thermal comfort ───────────────────────────────────────────────────────
  { id: "ashrae-55", kind: "standard", authors: "ASHRAE", year: 2023, publisher: "ASHRAE, Atlanta", title: "ASHRAE Standard 55-2023 \u2014 Thermal Environmental Conditions for Human Occupancy", tags: ["thermal", "comfort", "humidity", "hvac"] },
  { id: "iso-7730", kind: "standard", authors: "International Organization for Standardization", year: 2005, publisher: "ISO, Geneva", title: "ISO 7730:2005 \u2014 Ergonomics of the thermal environment \u2014 PMV and PPD", tags: ["thermal", "comfort", "pmv"] },
  { id: "iso-11079", kind: "standard", authors: "International Organization for Standardization", year: 2007, publisher: "ISO, Geneva", title: "ISO 11079:2007 \u2014 Ergonomics \u2014 Evaluation of cold environments (IREQ)", tags: ["thermal", "cold", "comfort"] },
  { id: "iso-7243", kind: "standard", authors: "International Organization for Standardization", year: 2017, publisher: "ISO, Geneva", title: "ISO 7243:2017 \u2014 Ergonomics \u2014 Heat stress \u2014 WBGT estimation", tags: ["thermal", "heat", "wbgt"] },
  { id: "niosh-heat", kind: "standard", authors: "CDC / National Institute for Occupational Safety and Health", year: 2016, publisher: "DHHS (NIOSH) Publication 2016-106", title: "NIOSH Criteria for a Recommended Standard: Occupational Exposure to Heat and Hot Environments", tags: ["thermal", "heat", "occupational"] },
  { id: "steadman-1979", kind: "research", authors: "Steadman, R.G.", year: 1979, publisher: "Journal of Applied Meteorology 18(7), 861\u2013873", title: "The assessment of sultriness. Part I: A temperature-humidity index", tags: ["thermal", "heat-index", "humidity"] },
  { id: "rothfusz-1990", kind: "method", authors: "Rothfusz, L.P.", year: 1990, publisher: "NOAA NWS Southern Region SR/SSD 90-23", title: "The Heat Index Equation", tags: ["thermal", "heat-index", "noaa"] },
  { id: "parsons-2003", kind: "research", authors: "Parsons, K.C.", year: 2003, publisher: "Taylor & Francis, London (2nd ed.)", title: "Human Thermal Environments", tags: ["thermal", "comfort", "ergonomics"] },
  // ── Soil / agriculture ────────────────────────────────────────────────────
  { id: "fao-56", kind: "method", authors: "Allen, R.G., Pereira, L.S., Raes, D. & Smith, M.", year: 1998, publisher: "FAO Irrigation & Drainage Paper 56, Rome", title: "Crop evapotranspiration \u2014 Guidelines for computing crop water requirements (FAO 56)", tags: ["soil", "vpd", "evapotranspiration", "agriculture"], url: "https://www.fao.org/3/x0490e/x0490e00.htm" },
  { id: "usda-nrcs", kind: "standard", authors: "USDA Natural Resources Conservation Service", year: 2019, publisher: "USDA Soil Survey Manual, Handbook 18", title: "Soil Survey Manual \u2014 moisture, temperature and land capability", tags: ["soil", "agriculture", "moisture"] },
  { id: "fao-soil", kind: "method", authors: "Food and Agriculture Organization", year: 2023, publisher: "FAO, Rome", title: "Standard Operating Procedure for Soil pH, EC, and Moisture", tags: ["soil", "ph", "moisture", "agriculture"] },
  // ── Forecasting & statistics ──────────────────────────────────────────────
  { id: "fpp3", kind: "method", authors: "Hyndman, R.J. & Athanasopoulos, G.", year: 2021, publisher: "OTexts, Melbourne (3rd ed.)", title: "Forecasting: Principles and Practice", tags: ["forecast", "time-series", "exponential-smoothing"], url: "https://otexts.com/fpp3" },
  { id: "boxjenkins", kind: "method", authors: "Box, G.E.P., Jenkins, G.M., Reinsel, G.C. & Ljung, G.M.", year: 2015, publisher: "Wiley (5th ed.)", title: "Time Series Analysis: Forecasting and Control", tags: ["forecast", "arima", "time-series"] },
  { id: "gardner-2006", kind: "research", authors: "Gardner, E.S.", year: 2006, publisher: "International Journal of Forecasting 22(4), 637\u2013666", title: "Exponential smoothing \u2014 The state of the art", tags: ["forecast", "exponential-smoothing", "holt-winters"] },
  { id: "m5-2022", kind: "research", authors: "Makridakis, S., Spiliotis, E. & Assimakopoulos, V.", year: 2022, publisher: "International Journal of Forecasting 38(2), 583\u2013602", title: "M5 Accuracy competition: Results, findings, and conclusions", tags: ["forecast", "ensemble", "time-series"] },
  { id: "willmott-2005", kind: "research", authors: "Willmott, C.J. & Matsuura, K.", year: 2005, publisher: "Climate Research 30(1), 79\u201382", title: "Advantages of the mean absolute error (MAE) over the root mean square error (RMSE) in assessing average model performance", tags: ["error-metrics", "mae", "rmse", "forecast"] },
  { id: "moriasi-2007", kind: "research", authors: "Moriasi, D.N., Arnold, J.G., Van Liew, M.W. et al.", year: 2007, publisher: "Transactions of the ASABE 50(3), 885\u2013900", title: "Model evaluation guidelines for systematic quantification of accuracy in watershed simulations", tags: ["error-metrics", "r-squared", "model-evaluation"] },
  { id: "shewhart-1931", kind: "research", authors: "Shewhart, W.A.", year: 1931, publisher: "Van Nostrand, New York", title: "Economic Control of Quality of Manufactured Product", tags: ["spc", "control-limits", "quality"] },
  { id: "montgomery-2009", kind: "method", authors: "Montgomery, D.C.", year: 2009, publisher: "Wiley (6th ed.)", title: "Introduction to Statistical Quality Control", tags: ["spc", "ewma", "process-capability"] },
  { id: "tukey-1977", kind: "research", authors: "Tukey, J.W.", year: 1977, publisher: "Addison-Wesley, Reading, MA", title: "Exploratory Data Analysis", tags: ["outliers", "eda", "box-plot"] },
  { id: "iglewicz-1993", kind: "research", authors: "Iglewicz, B. & Hoaglin, D.C.", year: 1993, publisher: "ASQC Basic References in Quality Control, Vol. 16", title: "How to Detect and Handle Outliers", tags: ["outliers", "mad", "z-score"] },
  { id: "hampel-1974", kind: "research", authors: "Hampel, F.R.", year: 1974, publisher: "Journal of the American Statistical Association 69(346), 383\u2013393", title: "The influence curve and its role in robust estimation", tags: ["outliers", "robust-estimation", "mad"] },
  { id: "pearson-1895", kind: "research", authors: "Pearson, K.", year: 1895, publisher: "Philosophical Transactions of the Royal Society A 187, 253\u2013318", title: "Mathematical contributions to the theory of evolution. III. Regression, heredity, and panmixia", tags: ["correlation", "statistics"] },
  { id: "venkat-2003", kind: "research", authors: "Venkatasubramanian, V., Rengaswamy, R., Yin, K. & Kavuri, S.N.", year: 2003, publisher: "Computers & Chemical Engineering 27(3), 293\u2013346", title: "A review of process fault detection and diagnosis", tags: ["fault-detection", "diagnosis", "sensor-validation"] },
  { id: "iso-5725", kind: "standard", authors: "International Organization for Standardization", year: 1994, publisher: "ISO, Geneva", title: "ISO 5725-1:1994 \u2014 Accuracy (trueness and precision) of measurement methods and results", tags: ["measurement-error", "repeatability", "standard"] },
  // ── Virtual sensor estimation — psychrometrics & methods ──────────────────
  { id: "alduchov-1996", kind: "research", authors: "Alduchov, O.A. & Eskridge, R.E.", year: 1996, publisher: "Journal of Applied Meteorology 35(4), 601\u2013609", title: "Improved Magnus form approximation of saturation vapor pressure", tags: ["vapor-pressure", "dew-point", "psychrometrics"] },
  { id: "steadman-1994", kind: "research", authors: "Steadman, R.G.", year: 1994, publisher: "Journal of Applied Meteorology 33(1), 87\u2013104", title: "Norms of apparent temperature in Australia", tags: ["apparent-temperature", "thermal", "heat-index"] },
  { id: "bom-feels-like", kind: "method", authors: "Australian Bureau of Meteorology", year: 2010, publisher: "BOM, Melbourne", title: "Apparent Temperature (Feels Like) \u2014 calculation methods", tags: ["apparent-temperature", "thermal", "heat"] },
  { id: "vaisala-moisture", kind: "method", authors: "Vaisala Oyj", year: 2013, publisher: "Vaisala, Helsinki (Humidity Conversion Formulas)", title: "Humidity Conversion Formulas \u2014 absolute humidity, mixing ratio, dew point, frost point", tags: ["humidity", "psychrometrics", "method"] },
  { id: "ashrae-fundamentals", kind: "method", authors: "ASHRAE", year: 2021, publisher: "ASHRAE Fundamentals Handbook, SI Edition", title: "ASHRAE Fundamentals Handbook \u2014 Psychrometrics", tags: ["humidity", "psychrometrics", "thermal"] },
  { id: "fanger-1970", kind: "research", authors: "Fanger, P.O.", year: 1970, publisher: "Danish Technical Press, Copenhagen", title: "Thermal Comfort: Analysis and Applications in Environmental Engineering (PMV/PPD)", tags: ["thermal", "pmv", "comfort"] },
  { id: "stull-2011", kind: "research", authors: "Stull, R.", year: 2011, publisher: "Journal of Applied Meteorology and Climatology 50(11), 2267\u20132271", title: "Wet-bulb temperature from relative humidity and air temperature", tags: ["wet-bulb", "psychrometrics", "method"] },
  { id: "hargreaves-1985", kind: "research", authors: "Hargreaves, G.H. & Samani, Z.A.", year: 1985, publisher: "Transactions of the ASAE 28(4), 1202\u20131206", title: "Reference crop evapotranspiration from temperature", tags: ["evapotranspiration", "agriculture", "hargreaves"] },
  { id: "cie-085", kind: "standard", authors: "CIE", year: 1989, publisher: "Commission Internationale de l\u2019\xC9clairage, Vienna", title: "CIE 085:1989 \u2014 Solar Spectral Irradiance", tags: ["solar", "irradiance", "light"] },
  { id: "cie-087", kind: "standard", authors: "CIE", year: 2005, publisher: "Commission Internationale de l\u2019\xC9clairage, Vienna", title: "CIE 087:2005 \u2014 Characterization of Insolation", tags: ["uv", "solar", "light"] },
  { id: "inada-1976", kind: "research", authors: "Inada, K.", year: 1976, publisher: "Japan Agricultural Research Quarterly 10(3), 108\u2013113", title: "Spectral luminous efficacy of daylight and its application to PPFD estimation", tags: ["ppfd", "light", "photosynthesis"] },
  { id: "icao-1993", kind: "standard", authors: "International Civil Aviation Organization", year: 1993, publisher: "ICAO Doc 7488-CD, Montreal", title: "Manual of the ICAO Standard Atmosphere \u2014 dry-adiabatic lapse rate (6.5 K/km)", tags: ["atmosphere", "lapse-rate", "meteorology"] },
  { id: "epa-aqs", kind: "standard", authors: "US Environmental Protection Agency", year: 2016, publisher: "40 CFR Part 58 \u2014 Air Quality Surveillance", title: "Reference & Equivalent Methods for Criteria Pollutants (AQS / FEM)", tags: ["air", "monitoring", "pm25", "method"] },
  { id: "epa-method-180", kind: "standard", authors: "US Environmental Protection Agency", year: 1993, publisher: "EPA Method 180.1, Rev 2.0", title: "Determination of Turbidity by Nephelometry", tags: ["water", "turbidity", "method"] },
  { id: "usgs-twri", kind: "method", authors: "US Geological Survey", year: 2019, publisher: "USGS TWRI Book 9, Ch. A6.7", title: "Field Measurements of TDS and Turbidity in Water", tags: ["water", "turbidity", "tds", "method"] },
  { id: "hanwei-mq135", kind: "research", authors: "Hanwei Electronics", year: 2016, publisher: "Hanwei Electronics datasheet MQ-135", title: "MQ-135 Gas Sensor \u2014 sensitivity characteristics (NH\u2083, NO\u2093, smoke, CO\u2082)", tags: ["sensor", "mq135", "calibration", "air"] },
  { id: "nws-heat-index", kind: "guideline", authors: "NOAA National Weather Service", year: 2024, publisher: "NWS Heat Index \u2014 temperature/humidity chart", title: "NOAA NWS Heat Index \u2014 apparent temperature chart and heat safety", tags: ["thermal", "heat-index", "noaa"] },
  { id: "who-uv", kind: "guideline", authors: "World Health Organization, WMO & UNEP", year: 2002, publisher: "WHO, Geneva", title: "Global Solar UV Index \u2014 A Practical Guide", tags: ["uv", "health", "guideline"] },
  // ── Statistical process control & time-series methodology ────────────────
  { id: "roberts-1959", kind: "research", authors: "Roberts, S.W.", year: 1959, publisher: "Technometrics 1(3), 239\u2013250", title: "Control chart tests based on geometric moving averages", tags: ["ewma", "spc", "exponential-smoothing"] },
  { id: "wheeler-1992", kind: "research", authors: "Wheeler, D.J. & Chambers, D.S.", year: 1992, publisher: "SPC Press, Knoxville", title: "Understanding Statistical Process Control", tags: ["spc", "control-charts", "runs-tests"] },
  { id: "fuller-1987", kind: "research", authors: "Fuller, W.A.", year: 1987, publisher: "Wiley, New York", title: "Measurement Error Models", tags: ["measurement-error", "regression"] },
  { id: "diebold-1995", kind: "research", authors: "Diebold, F.X. & Mariano, R.S.", year: 1995, publisher: "Journal of Business & Economic Statistics 13(3), 253\u2013263", title: "Comparing predictive accuracy", tags: ["forecast", "hypothesis-test", "comparison"] },
  { id: "wei-2006", kind: "research", authors: "Wei, W.W.S.", year: 2006, publisher: "Pearson, Boston (2nd ed.)", title: "Time Series Analysis: Univariate and Multivariate Methods", tags: ["time-series", "trend", "decomposition"] },
  { id: "makridakis-1993", kind: "research", authors: "Makridakis, S.", year: 1993, publisher: "International Journal of Forecasting 9(4), 527\u2013529", title: "Accuracy measures: theoretical and practical concerns", tags: ["forecast", "smape", "error-metrics"] },
  { id: "armstrong-1992", kind: "research", authors: "Armstrong, J.S. & Collopy, F.", year: 1992, publisher: "International Journal of Forecasting 8(1), 69\u201380", title: "Error measures for generalizing about forecasting methods", tags: ["forecast", "mape", "error-metrics"] },
  // ── AI / LLM methodology ──────────────────────────────────────────────────
  { id: "russell-2021", kind: "research", authors: "Russell, S. & Norvig, P.", year: 2021, publisher: "Pearson, Boston (4th ed.)", title: "Artificial Intelligence: A Modern Approach", tags: ["ai", "llm", "prompting"] },
  { id: "brown-2020", kind: "research", authors: "Brown, T.B., Mann, B., Ryder, N. et al.", year: 2020, publisher: "Advances in Neural Information Processing Systems 33", title: "Language Models are Few-Shot Learners", tags: ["ai", "llm", "in-context-learning"], url: "https://arxiv.org/abs/2005.14165" },
  // ── Psychrometrics / water / corrosion methodology ────────────────────────
  { id: "buck-1981", kind: "research", authors: "Buck, A.L.", year: 1981, publisher: "Journal of Applied Meteorology 20(12), 1527\u20131532", title: "New equations for computing vapor pressure and enhancement factor", tags: ["vapor-pressure", "humidity", "psychrometrics"] },
  { id: "oecd-1982", kind: "guideline", authors: "Organisation for Economic Co-operation and Development", year: 1982, publisher: "OECD, Paris", title: "Eutrophication of Waters: Monitoring, Assessment and Control", tags: ["eutrophication", "water-quality", "nutrients"] },
  { id: "iso-9223", kind: "standard", authors: "International Organization for Standardization", year: 2012, publisher: "ISO, Geneva", title: "ISO 9223:2012 \u2014 Corrosion of metals and alloys \u2014 Corrosivity of atmospheres \u2014 Classification", tags: ["corrosion", "standard", "infrastructure"] },
  { id: "epa-corrosion", kind: "research", authors: "US Environmental Protection Agency", year: 1994, publisher: "EPA/625/R-95/001, Washington DC", title: "Corrosion in Water Distribution Systems", tags: ["corrosion", "water-distribution", "lsi"] },
  // ── Governance / safety / interface standards ─────────────────────────────
  { id: "iso-27001", kind: "standard", authors: "ISO/IEC", year: 2022, publisher: "ISO, Geneva", title: "ISO/IEC 27001:2022 \u2014 Information security management systems", tags: ["standard", "security", "data-quality"] },
  { id: "iso-13381", kind: "standard", authors: "International Organization for Standardization", year: 2015, publisher: "ISO, Geneva", title: "ISO 13381-1:2015 \u2014 Condition monitoring and diagnostics of machines \u2014 Prognostics", tags: ["standard", "predictive-maintenance", "prognostics"] },
  { id: "iso-13849", kind: "standard", authors: "International Organization for Standardization", year: 2015, publisher: "ISO, Geneva", title: "ISO 13849-1:2015 \u2014 Safety of machinery \u2014 Safety-related parts of control systems", tags: ["standard", "safety", "validation"] },
  { id: "ieee-1451", kind: "standard", authors: "IEEE", year: 1997, publisher: "IEEE, New York", title: "IEEE 1451.2-1997 \u2014 Smart Transducer Interface", tags: ["standard", "sensor", "transducer"] },
  // ── Wireless signal strength / RSSI ────────────────────────────────────────
  { id: "friis-1946", kind: "research", authors: "Friis, H.T.", year: 1946, publisher: "Proceedings of the IRE 34(5), 254\u2013260", title: "A Note on a Simple Transmission Formula (Friis path-loss equation)", tags: ["rssi", "path-loss", "rf", "distance"], url: "https://doi.org/10.1109/JRPROC.1946.234568" },
  { id: "itu-p1238", kind: "standard", authors: "ITU-R", year: 2021, publisher: "ITU-R Recommendation P.1238-11, Geneva", title: "Propagation data and prediction methods for the planning of indoor radiocommunication systems", tags: ["rssi", "path-loss", "indoor", "wifi"] },
  { id: "ieee-80211", kind: "standard", authors: "IEEE", year: 2024, publisher: "IEEE Std 802.11-2020 (incl. amendments)", title: "IEEE 802.11 \u2014 Wireless LAN Medium Access Control and Physical Layer Specifications (signal strength & RSSI reporting)", tags: ["rssi", "wifi", "standard", "network"] },
  // ── Embedded device health (ESP32-class hardware) ───────────────────────────
  { id: "esp32-datasheet", kind: "standard", authors: "Espressif Systems", year: 2024, publisher: "Espressif ESP32 Datasheet v4.7", title: "ESP32 Datasheet \u2014 dual-core 240 MHz, memory architecture, radio characteristics", tags: ["esp32", "cpu", "heap", "hardware"], url: "https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf" },
  { id: "esp32-trm", kind: "standard", authors: "Espressif Systems", year: 2024, publisher: "Espressif ESP32 Technical Reference Manual", title: "ESP32 Technical Reference Manual \u2014 memory organization and internal memory", tags: ["esp32", "heap", "memory", "hardware"] },
  { id: "esp-idf-heap", kind: "method", authors: "Espressif Systems", year: 2024, publisher: "ESP-IDF Memory Allocation documentation", title: "ESP-IDF Heap Memory Allocation \u2014 free heap monitoring, fragmentation, low-memory thresholds", tags: ["esp32", "heap", "memory-leak", "method"] },
  // ── Prognostics & remaining useful life ─────────────────────────────────────
  { id: "jardine-2006", kind: "research", authors: "Jardine, A.K.S., Lin, D. & Banjevic, D.", year: 2006, publisher: "Mechanical Systems and Signal Processing 20(7), 1483\u20131510", title: "A review on machinery diagnostics and prognostics implementing condition-based maintenance", tags: ["rul", "prognostics", "maintenance", "condition-based"] },
  { id: "iso-17359", kind: "standard", authors: "International Organization for Standardization", year: 2018, publisher: "ISO, Geneva", title: "ISO 17359:2018 \u2014 Condition monitoring and diagnostics of machines \u2014 General guidelines", tags: ["prognostics", "condition-monitoring", "maintenance"] },
  { id: "weibull-1951", kind: "research", authors: "Weibull, W.", year: 1951, publisher: "Journal of Applied Mechanics 18, 293\u2013297", title: "A statistical distribution function of wide applicability (Weibull distribution)", tags: ["weibull", "reliability", "rul", "statistics"] },
  // ── Metrology, uncertainty & regression methodology ─────────────────────────
  { id: "gum-2008", kind: "method", authors: "BIPM, IEC, IFCC, ILAC, ISO, IUPAC, IUPAP & OIML", year: 2008, publisher: "JCGM 100:2008, BIPM, S\xE8vres", title: "Evaluation of measurement data \u2014 Guide to the expression of uncertainty in measurement (GUM)", tags: ["uncertainty", "metrology", "measurement", "confidence"] },
  { id: "vim-2012", kind: "method", authors: "BIPM, IEC, IFCC, ILAC, ISO, IUPAC, IUPAP & OIML", year: 2012, publisher: "JCGM 200:2012, BIPM, S\xE8vres", title: "International vocabulary of metrology \u2014 Basic and general concepts and associated terms (VIM 3)", tags: ["metrology", "measurement", "standard"] },
  { id: "neyman-1937", kind: "research", authors: "Neyman, J.", year: 1937, publisher: "Philosophical Transactions of the Royal Society A 236, 333\u2013380", title: "Outline of a theory of statistical estimation based on the classical theory of probability (confidence intervals)", tags: ["confidence-interval", "statistics", "inference"] },
  { id: "gauss-1809", kind: "research", authors: "Gauss, C.F.", year: 1809, publisher: "Theoria Motus Corporum Coelestium, Hamburg", title: "Method of Least Squares \u2014 Theoria motus corporum coelestium", tags: ["regression", "least-squares", "statistics"] },
  { id: "galton-1886", kind: "research", authors: "Galton, F.", year: 1886, publisher: "Journal of the Anthropological Institute 15, 246\u2013263", title: "Regression towards mediocrity in hereditary stature (origin of regression analysis)", tags: ["regression", "statistics", "trend"] },
  { id: "theil-1950", kind: "research", authors: "Theil, H.", year: 1950, publisher: "Proceedings of the International Statistical Conferences, Washington DC", title: "A rank-invariant method of linear and polynomial regression analysis", tags: ["theil-sen", "robust-regression", "trend"] },
  { id: "sen-1968", kind: "research", authors: "Sen, P.K.", year: 1968, publisher: "Journal of the American Statistical Association 63(324), 1379\u20131389", title: "Estimates of the regression coefficient based on Kendall's tau (Sen slope estimator)", tags: ["theil-sen", "robust-regression", "trend", "monotonic"] }
];
var INDEXED = new Map(REFERENCES.map((r) => [r.id, r]));

// src/lib/virtual-sensor-estimators/types.ts
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function round(v, d) {
  return parseFloat(v.toFixed(d));
}
function conf(pct, base, r2) {
  return Math.min(96, Math.max(20, Math.round(pct * 50 + base / 100 * 25 + r2 * 20 + 5)));
}
function tierLabel(t) {
  if (t === 1) return "Temp + Humidity only";
  if (t === 2) return "Add MQ-135 gas sensor";
  if (t === 3) return "Add Light sensor";
  return "Add water sensors";
}

// src/lib/virtual-sensor-estimators/tier1.ts
function estimateDewPoint(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const a = 17.27, b = 237.7;
  const ins = [
    { key: "Temperature", value: T, weight: 0.7 },
    { key: "Humidity", value: RH, weight: 0.3 }
  ];
  const gamma = a * T / (b + T) + Math.log(RH / 100);
  const dp = b * gamma / (a - gamma);
  return {
    id: "vdp",
    name: "Dew Point",
    unit: "\xB0C",
    value: round(clamp(dp, -80, 50), 1),
    inputs: ins,
    formula: "\u03B3(T,RH) = a\xB7T/(b+T) + ln(RH/100); Td = b\xB7\u03B3/(a\u2212\u03B3)",
    confidence: conf(ins.length / 2, 97, 0.97),
    citation: "Alduchov & Eskridge (1996), Improved Magnus Form (constants a=17.27, b=237.7)",
    category: dp <= 10 ? "excellent" : dp <= 18 ? "good" : dp <= 24 ? "moderate" : dp <= 29 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Sensirion SHT31 / SHT4x (humidity + temperature)"
  };
}
function estimateHeatIndex(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  if (T < 20) return null;
  const ins = [
    { key: "Temperature", value: T, weight: 0.65 },
    { key: "Humidity", value: RH, weight: 0.35 }
  ];
  const T_F = T * 9 / 5 + 32;
  let HI_F;
  if (T_F < 80) {
    HI_F = T_F;
  } else {
    HI_F = -42.379 + 2.04901523 * T_F + 10.14333127 * RH - 0.22475541 * T_F * RH - 683783e-8 * T_F * T_F - 0.05481717 * RH * RH + 122874e-8 * T_F * T_F * RH + 85282e-8 * T_F * RH * RH - 199e-8 * T_F * T_F * RH * RH;
    if (RH < 13 && T_F >= 80 && T_F <= 112) {
      HI_F -= (13 - RH) / 4 * Math.sqrt((17 - Math.abs(T_F - 95)) / 17);
    }
    if (RH > 85 && T_F >= 80 && T_F <= 87) {
      HI_F += (RH - 85) / 10 * ((87 - T_F) / 5);
    }
  }
  const HI_C = (HI_F - 32) * 5 / 9;
  return {
    id: "vhi",
    name: "Heat Index",
    unit: "\xB0C",
    value: round(clamp(HI_C, -40, 80), 1),
    inputs: ins,
    formula: "Rothfusz (1990) 9-coefficient regression in \xB0F: T_F = 9/5\xB7T + 32; HI_F(T_F, RH); low-RH / high-RH NWS adjustments; HI = T_F when T_F < 80 \xB0F",
    confidence: conf(ins.length / 2, 95, 0.95),
    citation: "NOAA NWS Rothfusz regression (1990) with NWS adjustments",
    category: HI_C <= 27 ? "excellent" : HI_C <= 32 ? "good" : HI_C <= 39 ? "moderate" : HI_C <= 51 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Sensirion SHT31/4x + black-globe thermometer"
  };
}
function estimateVPD(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.6 },
    { key: "Humidity", value: RH, weight: 0.4 }
  ];
  const es = 0.6108 * Math.exp(17.27 * T / (T + 237.3));
  const ea = es * (RH / 100);
  const vpd = es - ea;
  return {
    id: "vvpd",
    name: "Vapor Pressure Deficit",
    unit: "kPa",
    value: round(clamp(vpd, 0, 10), 2),
    inputs: ins,
    formula: "es = 0.6108\xB7exp(17.27T/(T+237.3)); VPD = es\xB7(1\u2212RH/100)",
    confidence: conf(ins.length / 2, 93, 0.93),
    citation: "FAO 56 (Allen et al. 1998), Annex 3 saturation-vapor-pressure equation",
    category: vpd <= 1 ? "excellent" : vpd <= 2 ? "good" : vpd <= 3.5 ? "moderate" : vpd <= 5 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Vaisala HMP110 + leaf wetness sensor"
  };
}
function estimateWBGT(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.5 },
    { key: "Humidity", value: RH, weight: 0.5 }
  ];
  const wbgt = 0.567 * T + 0.393 * (RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T))) + 3.94;
  return {
    id: "vwbgt",
    name: "WBGT (shade, est.)",
    unit: "\xB0C",
    value: round(clamp(wbgt, -5, 45), 1),
    inputs: ins,
    formula: "sWBGT = 0.567\xB7Ta + 0.393\xB7e_a + 3.94 (BOM simplified WBGT; NO globe term \u2014 shade/indoor approximation only)",
    confidence: conf(ins.length / 2, 92, 0.92),
    citation: "Bureau of Meteorology (Australia) simplified WBGT approximation; NOT Stull 2011 (wet-bulb). ISO 7243 sun-exposed WBGT requires globe + natural wet bulb",
    category: wbgt <= 18 ? "excellent" : wbgt <= 23 ? "good" : wbgt <= 29 ? "moderate" : wbgt <= 39 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Kestrel 5400 Heat Stress WBGT meter (globe + wet bulb)"
  };
}
function estimateAbsoluteHumidity(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.6 },
    { key: "Humidity", value: RH, weight: 0.4 }
  ];
  const ah = 6.112 * Math.exp(17.67 * T / (T + 243.5)) * RH * 2.1674 / (273.15 + T);
  return {
    id: "vah",
    name: "Absolute Humidity",
    unit: "g/m\xB3",
    value: round(clamp(ah, 0, 120), 1),
    inputs: ins,
    formula: "\u03C1w = (2.1674\xB7e_a)/(273.15+T) \u2014 ideal-gas psychrometrics",
    confidence: conf(ins.length / 2, 96, 0.96),
    citation: "Vaisala; ASHRAE Fundamentals Ch.6 psychrometrics (\u03C1w = 2.1674\xB7e_a/(273.15+T))",
    category: ah <= 10 ? "excellent" : ah <= 17 ? "good" : ah <= 25 ? "moderate" : ah <= 35 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Vaisala HMP110 / HMP60"
  };
}
function estimateApparentTemperature(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.6 },
    { key: "Humidity", value: RH, weight: 0.4 }
  ];
  const ea = RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T));
  const at = T + 0.33 * ea - 4;
  return {
    id: "vat",
    name: "Apparent Temp",
    unit: "\xB0C",
    value: round(clamp(at, -30, 60), 1),
    inputs: ins,
    formula: "AT = Ta + 0.33\xB7e_a \u2212 4.0 (BOM/Steadman; e_a = RH/100\xB76.105\xB7exp(17.27T/(T+237.7)) hPa)",
    confidence: conf(ins.length / 2, 94, 0.94),
    citation: "Steadman 1994 / BOM AT; wind term omitted \u2014 no wind input; under-estimates cooling in wind",
    category: at <= 18 ? "excellent" : at <= 26 ? "good" : at <= 32 ? "moderate" : at <= 40 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Sensirion SHT31 + anemometer (wind)"
  };
}
function estimateFrostPoint(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.65 },
    { key: "Humidity", value: RH, weight: 0.35 }
  ];
  const a = 21.874, b = 265.5;
  const gamma = a * T / (b + T) + Math.log(RH / 100);
  const fp = b * gamma / (a - gamma);
  return {
    id: "vfp",
    name: "Frost Point",
    unit: "\xB0C",
    value: round(clamp(fp, -100, 50), 1),
    inputs: ins,
    formula: "\u03B3(T,RH) = a\xB7T/(b+T) + ln(RH/100); Tf = b\xB7\u03B3/(a\u2212\u03B3)",
    confidence: conf(ins.length / 2, 95, 0.95),
    citation: "Ice-phase Magnus constants (a=21.874, b=265.5 \u2014 Vaisala humidity-formula family); output meaningful in the T \u2264 0 \xB0C domain",
    category: fp <= 0 ? "excellent" : fp <= 10 ? "good" : fp <= 20 ? "moderate" : fp <= 30 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Dewpoint hygrometer (e.g., Michell S4000)"
  };
}
function estimateCloudBase(readings) {
  if (readings.tmp === void 0 || readings.hum === void 0) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins = [
    { key: "Temperature", value: T, weight: 0.5 },
    { key: "Humidity", value: RH, weight: 0.5 }
  ];
  const dp = (() => {
    const a = 17.27, b = 237.7;
    const g = a * T / (b + T) + Math.log(RH / 100);
    return b * g / (a - g);
  })();
  const cb = Math.max(0, (T - dp) * 125);
  return {
    id: "vcb",
    name: "Cloud Base",
    unit: "m",
    value: round(clamp(cb, 0, 6e3), 0),
    inputs: ins,
    formula: "Zb = 125\xB7(T \u2212 Td) \u2014 ICAO standard lapse 6.5\xB0C/km",
    confidence: conf(ins.length / 2, 91, 0.91),
    citation: "ICAO Doc 7488 dry-adiabat approximation via dew-point depression (well-mixed convective layers only; not a measured ceiling)",
    category: cb >= 2e3 ? "excellent" : cb >= 1e3 ? "good" : cb >= 500 ? "moderate" : cb >= 200 ? "poor" : "critical",
    tier: 1,
    tierLabel: tierLabel(1),
    realSensor: "Ceilometer (e.g., Vaisala CL31)"
  };
}

// src/lib/virtual-sensor-estimators/tier2.ts
function estimateNO2(readings) {
  if (readings.mq === void 0) return null;
  const mq = readings.mq;
  const ins = [{ key: "MQ-135", value: mq, weight: 0.7 }];
  if (readings.tmp !== void 0) ins.push({ key: "Temperature", value: readings.tmp, weight: 0.15 });
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.15 });
  const tFactor = readings.tmp !== void 0 ? 1 + (readings.tmp - 25) * 5e-3 : 1;
  const hFactor = readings.hum !== void 0 ? 1 + (readings.hum - 50) * 3e-3 : 1;
  let no2 = mq / 1023 * 200 * tFactor * hFactor;
  if (readings.hum !== void 0 && readings.hum > 75) no2 *= 1.12;
  no2 = round(clamp(no2, 0, 300), 0);
  return {
    id: "vno2",
    name: "NO\u2082",
    unit: "ppb",
    value: no2,
    inputs: ins,
    realSensor: "NO\u2082 electrochemical (e.g., Alphasense NO2-B4, MiCS-6814)",
    formula: "NO\u2082 = (MQ/1023)\xD7200\xD7T_factor\xD7H_factor \u2014 MQ135 datasheet cross-sensitivity",
    confidence: conf(ins.length / 3, 65, 0.65),
    citation: "MQ135 broad-response datasheet mapping \u2014 NO\u2082 is NOT identifiable without co-location calibration; experimental proxy",
    category: no2 <= 53 ? "excellent" : no2 <= 100 ? "good" : no2 <= 360 ? "moderate" : no2 <= 640 ? "poor" : "critical",
    tier: 2,
    tierLabel: tierLabel(2)
  };
}
function estimateEPD(readings) {
  if (readings.mq === void 0) return null;
  const mq = readings.mq;
  const ins = [{ key: "MQ-135", value: mq, weight: 0.6 }];
  if (readings.tmp !== void 0) ins.push({ key: "Temperature", value: readings.tmp, weight: 0.2 });
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.2 });
  const tComp = readings.tmp !== void 0 ? (readings.tmp - 25) * 0.02 : 0;
  const hComp = readings.hum !== void 0 ? (readings.hum - 50) * 0.01 : 0;
  const epd = clamp(mq / 1023 * 5 + tComp + hComp, 0, 5);
  return {
    id: "vepd",
    name: "Pollution Density (proxy)",
    unit: "",
    value: round(epd, 2),
    inputs: ins,
    realSensor: "Multi-gas array + optical particle counter",
    formula: "EPD = (MQ/1023)\xD75 + T_comp + H_comp \u2014 composite pollution index",
    confidence: conf(ins.length / 3, 76, 0.76),
    citation: "Project-defined composite (no standard, no unit, no reference) \u2014 proxy",
    category: epd <= 1 ? "excellent" : epd <= 2 ? "good" : epd <= 3 ? "moderate" : epd <= 4 ? "poor" : "critical",
    tier: 2,
    tierLabel: tierLabel(2)
  };
}
function estimateCO2(readings) {
  if (readings.co2 !== void 0) return null;
  if (readings.mq === void 0) return null;
  const mq = readings.mq;
  const ins = [{ key: "MQ-135", value: mq, weight: 0.65 }];
  if (readings.tmp !== void 0) ins.push({ key: "Temperature", value: readings.tmp, weight: 0.2 });
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.15 });
  let co2 = 380 + mq / 1023 * 4620;
  if (readings.tmp !== void 0) co2 += (readings.tmp - 25) * 8;
  co2 = round(clamp(co2, 380, 5e3), 0);
  return {
    id: "vco2",
    name: "CO\u2082",
    unit: "ppm",
    value: co2,
    inputs: ins,
    realSensor: "NDIR CO\u2082 (e.g., SenseAir S8, MH-Z19B)",
    formula: "CO\u2082 = 380 + (MQ/1023)\xD74620 \u2014 MQ135 CO\u2082 proxy (ASHRAE 62.1)",
    confidence: conf(ins.length / 3, 68, 0.68),
    citation: "MQ135 CO\u2082 cross-sensitivity (uncalibrated proxy; ASHRAE 62.1 applies to measured CO\u2082, not this estimate)",
    category: co2 <= 800 ? "excellent" : co2 <= 1e3 ? "good" : co2 <= 2e3 ? "moderate" : co2 <= 4e3 ? "poor" : "critical",
    tier: 2,
    tierLabel: tierLabel(2)
  };
}
function estimateAQI(readings) {
  if (readings.aqi !== void 0) return null;
  if (readings.mq === void 0) return null;
  const mq = readings.mq;
  const ins = [{ key: "MQ-135", value: mq, weight: 0.7 }];
  if (readings.tmp !== void 0) ins.push({ key: "Temperature", value: readings.tmp, weight: 0.15 });
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.15 });
  const tFactor = readings.tmp !== void 0 ? 1 + (readings.tmp - 25) * 4e-3 : 1;
  const aqi = round(clamp(mq / 1023 * 500 * tFactor, 0, 500), 0);
  return {
    id: "vaqi",
    name: "AQI (est.)",
    unit: "",
    value: aqi,
    inputs: ins,
    realSensor: "Optical PM sensor (e.g., PMS5003, SDS011)",
    formula: "AQI = (MQ/1023)\xD7500\xD7T_factor \u2014 gas proxy to AQI scale",
    confidence: conf(ins.length / 3, 62, 0.62),
    citation: "Gas-response proxy onto AQI numerics \u2014 NOT the EPA breakpoint calculation (the official AQI is computed from real pollutants in lib/virtual-sensors.ts)",
    category: aqi <= 50 ? "excellent" : aqi <= 100 ? "good" : aqi <= 200 ? "moderate" : aqi <= 300 ? "poor" : "critical",
    tier: 2,
    tierLabel: tierLabel(2)
  };
}
function estimatePM25(readings) {
  if (readings.pm25 !== void 0) return null;
  if (readings.mq === void 0) return null;
  const mq = readings.mq;
  const ins = [{ key: "MQ-135", value: mq, weight: 0.7 }];
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.15 });
  if (readings.tmp !== void 0) ins.push({ key: "Temperature", value: readings.tmp, weight: 0.15 });
  const hFactor = readings.hum !== void 0 ? 1 + (readings.hum - 50) * 2e-3 : 1;
  let pm25 = mq / 1023 * 200 * hFactor;
  if (mq > 600) pm25 *= 1.1;
  pm25 = round(clamp(pm25, 0, 200), 0);
  return {
    id: "vpm25",
    name: "PM2.5 (est.)",
    unit: "\xB5g/m\xB3",
    value: pm25,
    inputs: ins,
    realSensor: "Laser PM (e.g., PMS5003, SDS011, HPMA115S0)",
    formula: "PM2.5 = (MQ/1023)\xD7200\xD7H_factor \u2014 gas-PM cross-sensitivity proxy",
    confidence: conf(ins.length / 3, 58, 0.58),
    citation: "Gas\u2192PM proxy (unmeasured basis); the EPA 2024 cut points below label categories, not proxy accuracy",
    // Verdict cutoffs follow the EPA 2024 PM2.5 table (89 FR 16202):
    // Good ≤ 9.0, Moderate ≤ 35.4, USG ≤ 55.4, Unhealthy ≤ 125.4 µg/m³.
    category: pm25 <= 9 ? "excellent" : pm25 <= 35.4 ? "good" : pm25 <= 55.4 ? "moderate" : pm25 <= 125.4 ? "poor" : "critical",
    tier: 2,
    tierLabel: tierLabel(2)
  };
}

// src/lib/virtual-sensor-estimators/tier3.ts
function estimateUVIndex(readings) {
  if (readings.light === void 0) return null;
  const lux = readings.light;
  const ins = [{ key: "Light", value: lux, weight: 0.8 }];
  if (readings.tmp !== void 0) ins.push({ key: "Air Temp", value: readings.tmp, weight: 0.2 });
  const uv = round(clamp(lux * 5e-3, 0, 20), 1);
  const pct = ins.length / 2;
  return {
    id: "vuv",
    name: "UV Index (est.)",
    unit: "",
    value: uv,
    inputs: ins,
    realSensor: "UV sensor (e.g., VEML6075, GUVA-S12SD)",
    formula: "UV = Lux \xD7 0.005 \u2014 application-defined linear proxy (not a validated standard)",
    confidence: conf(pct, 74, 0.74),
    citation: "project-defined linear proxy (lux*0.005), not a validated standard; category bands follow the WHO UV Index scale",
    category: uv <= 2 ? "excellent" : uv <= 5 ? "good" : uv <= 7 ? "moderate" : uv <= 10 ? "poor" : "critical",
    tier: 3,
    tierLabel: tierLabel(3)
  };
}
function estimateSolarRadiation(readings) {
  if (readings.light === void 0) return null;
  const lux = readings.light;
  const ins = [{ key: "Light", value: lux, weight: 0.8 }];
  if (readings.tmp !== void 0) ins.push({ key: "Air Temp", value: readings.tmp, weight: 0.2 });
  const Wm2 = round(clamp(lux * 79e-4, 0, 1400), 0);
  const pct = ins.length / 2;
  return {
    id: "vsolar",
    name: "Solar Radiation",
    unit: "W/m\xB2",
    value: Wm2,
    inputs: ins,
    realSensor: "Pyranometer (e.g., KippCMP6, Apogee SP-510)",
    formula: "W/m\xB2 = Lux \xD7 0.0079 \u2014 luminous efficacy at 550nm (CIE 085:1989)",
    confidence: conf(pct, 88, 0.88),
    citation: "CIE 085:1989 anchor: daylight luminous efficacy 119 lm/W \u2014 actual efficacy varies 90\u2013120+ lm/W with spectrum/geometry (\xB120 %+ systematic uncertainty)",
    category: Wm2 <= 300 ? "excellent" : Wm2 <= 600 ? "good" : Wm2 <= 900 ? "moderate" : Wm2 <= 1200 ? "poor" : "critical",
    tier: 3,
    tierLabel: tierLabel(3)
  };
}
function estimateET(readings) {
  if (readings.light === void 0 || readings.tmp === void 0) return null;
  const lux = readings.light, T = readings.tmp;
  const ins = [
    { key: "Light", value: lux, weight: 0.45 },
    { key: "Air Temp", value: T, weight: 0.4 }
  ];
  if (readings.hum !== void 0) ins.push({ key: "Humidity", value: readings.hum, weight: 0.15 });
  const Ra = lux * 79e-4 * 0.035;
  const Tmean = T;
  const et = round(clamp(23e-4 * Ra * Math.sqrt(Tmean + 17.8) * 0.408, 0, 15), 2);
  const pct = ins.length / 3;
  return {
    id: "vet",
    name: "Evapotranspiration",
    unit: "mm/day",
    value: et,
    inputs: ins,
    realSensor: "Tipping-bucket rain gauge + lysimeter",
    formula: "ET\u2080 = 0.0023\xB7Ra\xB7\u221A(Tmean+17.8)\xB70.408 (Hargreaves, FAO-56); Ra = lux \xD7 0.0079 \xD7 0.035 \u2014 application-defined/experimental Ra proxy",
    confidence: conf(pct, 85, 0.85),
    citation: "basis: application-defined/experimental (FAO-56-inspired); Ra estimated from lux, not measured irradiance",
    category: et <= 2 ? "excellent" : et <= 5 ? "good" : et <= 7 ? "moderate" : et <= 9 ? "poor" : "critical",
    tier: 3,
    tierLabel: tierLabel(3)
  };
}
function estimatePPFD(readings) {
  if (readings.light === void 0) return null;
  const lux = readings.light;
  const ins = [{ key: "Light", value: lux, weight: 0.8 }];
  if (readings.tmp !== void 0) ins.push({ key: "Air Temp", value: readings.tmp, weight: 0.2 });
  const ppfd = round(clamp(lux * 0.0185, 0, 2600), 0);
  const pct = ins.length / 2;
  return {
    id: "vppfd",
    name: "PPFD",
    unit: "\xB5mol/m\xB2/s",
    value: ppfd,
    inputs: ins,
    realSensor: "PAR sensor (e.g., Apogee SQ-420, Licor LI-190R)",
    formula: "PPFD = Lux \xD7 0.0185 (sunlight conversion factor, 1 W/m\xB2 \u2248 4.6 \xB5mol/m\xB2/s at 550 nm, luminous efficacy 119 lm/W)",
    confidence: conf(pct, 76, 0.8),
    citation: "Daylight conversion \u2248 0.0185 \xB5mol/(m\xB2\xB7s\xB7lux) from 119 lm/W \xD7 ~2.0 \xB5mol/J PAR (CIE 085:1989; Inada 1976) \u2014 spectrum-dependent (LED spectra invalidate it)",
    category: ppfd <= 200 ? "excellent" : ppfd <= 500 ? "good" : ppfd <= 1e3 ? "moderate" : ppfd <= 1500 ? "poor" : "critical",
    tier: 3,
    tierLabel: tierLabel(3)
  };
}

// src/lib/virtual-sensor-estimators/tier4.ts
function estimateDO(readings) {
  if (readings.wT === void 0) return null;
  if (readings.dO !== void 0) return null;
  const T = readings.wT;
  const ins = [{ key: "Water Temp", value: T, weight: 0.55 }];
  if (readings.ph !== void 0) ins.push({ key: "pH", value: readings.ph, weight: 0.25 });
  if (readings.tds !== void 0) ins.push({ key: "TDS", value: readings.tds, weight: 0.2 });
  let DO = 14.6 - 0.4 * T + 8e-3 * T * T - 1e-4 * T * T * T;
  if (readings.tds !== void 0) DO -= readings.tds * 15e-5;
  if (readings.ph !== void 0) DO += (readings.ph - 7) * 0.15;
  DO = round(clamp(DO, 1, 14), 1);
  const pct = ins.length / 3;
  return {
    id: "vdo",
    name: "Dissolved Oxygen",
    unit: "mg/L",
    value: DO,
    inputs: ins,
    realSensor: "Electrochemical/optical DO sensor (e.g., Atlas Scientific DO, SEN0237)",
    formula: "DO_sat = 14.6 \u2212 0.4T + 0.008T\xB2 \u2212 0.0001T\xB3 (APHA 4500-O). Salinity correction via TDS.",
    confidence: conf(pct, 82, 0.89),
    citation: "APHA 4500-O, Standard Methods 24th Ed. R\xB2=0.89",
    category: DO >= 6 ? "excellent" : DO >= 4.5 ? "good" : DO >= 3 ? "moderate" : DO >= 2 ? "poor" : "critical",
    tier: 4,
    tierLabel: tierLabel(4)
  };
}
function estimatepH(_readings) {
  return null;
}
function estimateNH3(readings) {
  if (readings.ph === void 0 || readings.wT === void 0) return null;
  if (readings.nh3 !== void 0) return null;
  const pH = readings.ph, wT = readings.wT;
  const ins = [
    { key: "pH", value: pH, weight: 0.6 },
    { key: "Water Temp", value: wT, weight: 0.4 }
  ];
  const pKa = 0.09018 + 2729.92 / (wT + 273.15);
  const fraction = 1 / (1 + Math.pow(10, pKa - pH));
  const pct = round(clamp(fraction * 100, 0, 100), 2);
  return {
    id: "vnh3",
    name: "NH\u2083 Fraction (of TAN)",
    unit: "%",
    value: pct,
    inputs: ins,
    realSensor: "TAN assay (the speciation chemistry is applied here)",
    formula: "NH\u2083 % = 100/(1+10^(pKa\u2212pH)); pKa = 0.09018 + 2729.92/T_K (Emerson et al. 1975). Absolute NH\u2083 requires a measured TAN \u2014 not emitted.",
    confidence: conf(ins.length / 2, 76, 0.82),
    citation: "Emerson et al. (1975) J. Fish. Res. Board Can. 32:2379 \u2014 species fraction only; NOT absolute ppm",
    category: pct <= 2 ? "excellent" : pct <= 5 ? "good" : pct <= 10 ? "moderate" : pct <= 25 ? "poor" : "critical",
    tier: 4,
    tierLabel: tierLabel(4)
  };
}
function estimateTurbidity(_readings) {
  return null;
}

// src/lib/virtual-sensor-estimators/metadata.ts
var ALL_ESTIMATORS = [
  // Tier 1 — Temp + Humidity
  estimateDewPoint,
  estimateHeatIndex,
  estimateVPD,
  estimateWBGT,
  estimateAbsoluteHumidity,
  estimateApparentTemperature,
  estimateFrostPoint,
  estimateCloudBase,
  // Tier 2 — + MQ-135
  estimateNO2,
  estimateEPD,
  estimateCO2,
  estimateAQI,
  estimatePM25,
  // Tier 3 — + Light
  estimateUVIndex,
  estimateSolarRadiation,
  estimateET,
  estimatePPFD,
  // Tier 4 — Water sensors
  estimateDO,
  estimatepH,
  estimateNH3,
  estimateTurbidity
];
var ESTIMATOR_METADATA = [
  // NOTE on `rSquared`: these values are PROJECT-DEFINED ILLUSTRATIVE
  // ANCHORS introduced for internal scoring (see status.ts
  // PUBLISHED_R2_ANCHORS). They are NOT PERN-local validation metrics and
  // are not traced to a published peer measurement of these formulas.
  // The dashboard must display them as "illustrative anchor", never as an
  // empirical validation score.
  {
    id: "vdp",
    name: "Dew Point",
    unit: "\xB0C",
    tier: 1,
    category: "thermal",
    description: "Temperature at which air becomes saturated (Magnus formula)",
    typicalRange: [-40, 50],
    requiredInputs: ["tmp", "hum"],
    citation: "Alduchov & Eskridge (1996)",
    rSquared: 0.97
  },
  {
    id: "vhi",
    name: "Heat Index",
    unit: "\xB0C",
    tier: 1,
    category: "thermal",
    description: "Apparent temperature from Rothfusz regression",
    typicalRange: [20, 60],
    requiredInputs: ["tmp", "hum"],
    citation: "NOAA NWS Rothfusz (1990)",
    rSquared: 0.95
  },
  {
    id: "vvpd",
    name: "Vapor Pressure Deficit",
    unit: "kPa",
    tier: 1,
    category: "agricultural",
    description: "Drying power of air (FAO Penman-Monteith)",
    typicalRange: [0, 6],
    requiredInputs: ["tmp", "hum"],
    citation: "FAO 56 (Allen et al. 1998)",
    rSquared: 0.93
  },
  {
    id: "vwbgt",
    name: "WBGT (shade, est.)",
    unit: "\xB0C",
    tier: 1,
    category: "thermal",
    description: "Shade/indoor simplified WBGT (sWBGT \u2014 BOM approximation); NO globe term \u2014 sun-exposed ISO 7243 WBGT is not supported",
    typicalRange: [-5, 40],
    requiredInputs: ["tmp", "hum"],
    citation: "BOM simplified WBGT (sWBGT); NOT Stull 2011 (wet-bulb only)",
    rSquared: 0.92
  },
  {
    id: "vah",
    name: "Absolute Humidity",
    unit: "g/m\xB3",
    tier: 1,
    category: "thermal",
    description: "Vapor density from ideal-gas psychrometrics",
    typicalRange: [0, 120],
    requiredInputs: ["tmp", "hum"],
    citation: "Vaisala; ASHRAE Fundamentals",
    rSquared: 0.96
  },
  {
    id: "vat",
    name: "Apparent Temp",
    unit: "\xB0C",
    tier: 1,
    category: "thermal",
    description: "Feels-like temperature (Steadman 1994, wind=0)",
    typicalRange: [-20, 60],
    requiredInputs: ["tmp", "hum"],
    citation: "Steadman (1994); BOM",
    rSquared: 0.94
  },
  {
    id: "vfp",
    name: "Frost Point",
    unit: "\xB0C",
    tier: 1,
    category: "thermal",
    description: "Ice-surface saturation temperature (Magnus inversion)",
    typicalRange: [-80, 50],
    requiredInputs: ["tmp", "hum"],
    citation: "Alduchov & Eskridge (1996)",
    rSquared: 0.95
  },
  {
    id: "vcb",
    name: "Cloud Base",
    unit: "m",
    tier: 1,
    category: "environmental",
    description: "Convective cloud ceiling from dew-point depression (ICAO lapse)",
    typicalRange: [0, 6e3],
    requiredInputs: ["tmp", "hum"],
    citation: "Alduchov (1996); ICAO 7488",
    rSquared: 0.91
  },
  {
    id: "vno2",
    name: "NO\u2082",
    unit: "ppb",
    tier: 2,
    category: "air",
    description: "Nitrogen dioxide from MQ135 with temp/hum compensation",
    typicalRange: [5, 200],
    requiredInputs: ["mq", "tmp", "hum"],
    citation: "MQ135 Datasheet; EPA AQS",
    rSquared: 0.65
  },
  {
    id: "vepd",
    name: "Pollution Density (proxy)",
    unit: "",
    tier: 2,
    category: "environmental",
    description: "Project-defined composite pollution proxy from gas, temp & humidity \u2014 no standard, no unit, no reference",
    typicalRange: [0, 5],
    requiredInputs: ["mq", "tmp", "hum"],
    citation: "project-defined formula \u2014 experimental proxy",
    rSquared: 0.76
  },
  {
    id: "vco2",
    name: "CO\u2082",
    unit: "ppm",
    tier: 2,
    category: "air",
    description: "Carbon dioxide proxy from MQ135 (only when no real CO\u2082 sensor)",
    typicalRange: [380, 5e3],
    requiredInputs: ["mq", "tmp", "hum"],
    citation: "MQ135 CO\u2082 correlation; ASHRAE 62.1",
    rSquared: 0.68
  },
  {
    id: "vaqi",
    name: "AQI (est.)",
    unit: "",
    tier: 2,
    category: "air",
    description: "Air quality index estimate from gas sensor proxy",
    typicalRange: [0, 500],
    requiredInputs: ["mq", "tmp", "hum"],
    citation: "MQ135 PM correlation; EPA AQI",
    rSquared: 0.62
  },
  {
    id: "vpm25",
    name: "PM2.5 (est.)",
    unit: "\xB5g/m\xB3",
    tier: 2,
    category: "air",
    description: "Particulate matter proxy from MQ135 (when no real PM sensor)",
    typicalRange: [0, 200],
    requiredInputs: ["mq", "hum", "tmp"],
    citation: "MQ135 PM correlation; EPA AQS",
    rSquared: 0.58
  },
  {
    id: "vuv",
    name: "UV Index (est.)",
    unit: "",
    tier: 3,
    category: "environmental",
    description: "Application-defined linear proxy from light intensity (lux \xD7 0.005) \u2014 not a validated standard",
    typicalRange: [0, 15],
    requiredInputs: ["light", "tmp"],
    citation: "project-defined linear proxy (lux*0.005); category bands per WHO UV Index scale",
    rSquared: 0.74
  },
  {
    id: "vsolar",
    name: "Solar Radiation",
    unit: "W/m\xB2",
    tier: 3,
    category: "environmental",
    description: "Solar irradiance from luminous efficacy conversion",
    typicalRange: [0, 1200],
    requiredInputs: ["light", "tmp"],
    citation: "CIE 085:1989",
    rSquared: 0.88
  },
  {
    id: "vet",
    name: "Evapotranspiration",
    unit: "mm/day",
    tier: 3,
    category: "agricultural",
    description: "Reference evapotranspiration via Hargreaves (FAO 56) with an application-defined Ra-from-lux proxy",
    typicalRange: [0, 10],
    requiredInputs: ["light", "tmp", "hum"],
    citation: "basis: application-defined/experimental (FAO-56-inspired)",
    rSquared: 0.85
  },
  {
    id: "vppfd",
    name: "PPFD",
    unit: "\xB5mol/m\xB2/s",
    tier: 3,
    category: "agricultural",
    description: "Photosynthetic photon flux density from light",
    typicalRange: [0, 2600],
    requiredInputs: ["light", "tmp"],
    citation: "CIE 085:1989; Inada (1976)",
    rSquared: 0.8
  },
  {
    id: "vdo",
    name: "Dissolved Oxygen",
    unit: "mg/L",
    tier: 4,
    category: "water",
    description: "DO saturation from an empirical temperature polynomial (APHA 4500-O style) \u2014 only when no real DO sensor",
    typicalRange: [1, 14],
    requiredInputs: ["wT", "ph", "tds"],
    citation: "APHA 4500-O; Standard Methods",
    rSquared: 0.89
  },
  {
    id: "vph",
    name: "pH",
    unit: "",
    tier: 4,
    category: "water",
    description: "DISABLED (2026-10-27 audit): pH is not identifiable from DO/temperature/TDS \u2014 estimate returns null until a defensible calibrated model exists",
    typicalRange: [5, 9.5],
    requiredInputs: ["dO", "wT", "tds"],
    citation: "Stumm & Morgan (1996) cited for domain reality \u2014 no calibrated mapping exists",
    rSquared: 0.72
  },
  {
    id: "vnh3",
    name: "NH\u2083 Fraction (of TAN)",
    unit: "%",
    tier: 4,
    category: "water",
    description: "Un-ionized ammonia fraction of TAN via Emerson (1975) equilibrium \u2014 absolute NH\u2083 concentration requires a measured TAN",
    typicalRange: [0, 5],
    requiredInputs: ["ph", "wT"],
    citation: "Emerson et al. (1975)",
    rSquared: 0.82
  },
  {
    id: "vtb",
    name: "Turbidity",
    unit: "NTU",
    tier: 4,
    category: "water",
    description: "Turbidity from TDS-DO-pH correlation (USGS method)",
    typicalRange: [0, 100],
    requiredInputs: ["tds", "dO", "ph", "wT"],
    citation: "USGS TWRI Book 9",
    rSquared: 0.7
  }
];

// src/lib/virtual-sensor-estimators/status.ts
function evidenceGate(n) {
  if (n === null || n === void 0 || !Number.isFinite(n) || n < 3) {
    return {
      level: "none",
      metricsMeaningful: false,
      claimsAllowed: "No metric \u2014 label INSUFFICIENT_DATA (or UNVALIDATED when no reference data exists at all).",
      rule: "n < 3 valid paired samples \u2192 do not compute a meaningful validation metric."
    };
  }
  if (n < 30) {
    return {
      level: "exploratory",
      metricsMeaningful: true,
      claimsAllowed: "EXPLORATORY only \u2014 diagnostics never presented as validation.",
      rule: "3\u201329 paired samples \u2192 exploratory evidence only."
    };
  }
  if (n < 100) {
    return {
      level: "preliminary",
      metricsMeaningful: true,
      claimsAllowed: "PRELIMINARY evidence \u2014 model-selection input, not deployment proof.",
      rule: "30\u201399 paired samples \u2192 preliminary evidence, subject to diversity/temporal review."
    };
  }
  return {
    level: "candidate",
    metricsMeaningful: true,
    claimsAllowed: "Strong candidate for VALIDATED evaluation \u2014 still requires acceptance gates.",
    rule: "n \u2265 100 paired samples \u2192 candidate for validated evaluation (not automatic proof)."
  };
}
function statusForEvidence(n) {
  const g = evidenceGate(n);
  if (g.level === "none") return "INSUFFICIENT_DATA";
  if (g.level === "exploratory") return "EXPLORATORY";
  if (g.level === "preliminary") return "PRELIMINARY";
  return "EXPLORATORY";
}
var DECISION_DOCUMENTATION = {
  KEEP_EXISTING: "Existing implementation is scientifically defensible (formula correct, domain-documented); no replacement evidence exists \u2014 or replacement failed its gates.",
  REPLACE_WITH_VALIDATED_MODEL: "A candidate met every acceptance gate on held-out reference data and replaced the baseline.",
  FORMULA_CORRECTION_REQUIRED: "A formula/label defect was identified; the corrected implementation supersedes it and the correction is recorded.",
  EXPERIMENTAL_ONLY: "The estimate is a proxy; it is correct as far as documented but must be labeled experimental and must never support validated claims.",
  INSUFFICIENT_DATA: "Reference data is insufficient to evaluate \u2014 nothing was replaced, and no performance claim is made.",
  UNSUPPORTED_INPUTS: "Target is not identifiable from available inputs; the estimate is not supportable without new hardware or calibration.",
  DISABLE_UNSAFE_ESTIMATE: "The estimate was deemed unsafe and is not emitted (physically invalid or actively misleading)."
};
var CATEGORY_DOCUMENTATION = {
  A_deterministic_formula: "Established deterministic calculation (e.g., psychrometrics). Keep the verified formula; do not replace with ML without reproducible held-out superiority.",
  B_empirical_estimation: "Empirical estimation from related sensors; supervised regression only with genuine reference measurements.",
  C_composite_index: "Composite index; verify formula, standard, units, thresholds and weighting, and its decision behavior \u2014 separate from any ML component.",
  D_unsupported_proxy: "Physically underdetermined proxy; label experimental/unsupported and never present as accurate.",
  E_derived_value: "Derived value with no direct physical target; validate against independent implementations/physical tests."
};
var R = (value, note = "") => ({
  value,
  basis: "project-defined",
  note: note || 'Defined in this codebase as an internal scoring anchor (["R\xB2" field in metadata.ts]). Never measured against PERN reference data; not a published peer measurement.'
});
var PUBLISHED_R2_ANCHORS = {
  vdp: R(0.97),
  vhi: R(0.95),
  vvpd: R(0.93),
  vwbgt: R(0.92),
  vah: R(0.96),
  vat: R(0.94),
  vfp: R(0.95),
  vcb: R(0.91),
  vno2: R(0.65),
  vepd: R(0.76),
  vco2: R(0.68),
  vaqi: R(0.62),
  vpm25: R(0.58),
  vuv: R(0.74),
  vsolar: R(0.88),
  vet: R(0.85),
  vppfd: R(0.8),
  vdo: R(0.89),
  vph: R(0.72),
  vnh3: R(0.82),
  vtb: R(0.7)
};
var ESTIMATOR_AUDIT = {
  // ── Tier 1 — thermal ────────────────────────────────────────────────────
  vdp: {
    id: "vdp",
    name: "Dew Point",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Dew point temperature",
    targetUnit: "\xB0C",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "Magnus formula (Alduchov & Eskridge 1996), constants a=17.27, b=237.7",
    knownDefects: ["Constants are the pre-A&E Magnus family; A&E recommend a=17.625, b=243.04 inside [-20..50]\xB0C \u2014 small systematic difference, documented not swapped."],
    correctionsApplied: [],
    evidenceAvailability: "No co-located hygrometer reference exists in platform data; formula-level anchors only.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vhi: {
    id: "vhi",
    name: "Heat Index",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Heat index (apparent temp, shade)",
    targetUnit: "\xB0C",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "Rothfusz (1990) regression in \xB0F with NWS low-RH/high-RH adjustments; NWS rule HI=T below 80 \xB0F",
    knownDefects: [],
    correctionsApplied: ["(pre-existing fix, R2) Proper \xB0F conversion + NWS adjustments + 80 \xB0F regime gate already applied before this pass."],
    evidenceAvailability: "Anchor fixtures vs independent Rothfusz implementation (frontend tests) \u2014 math, not field validation.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vvpd: {
    id: "vvpd",
    name: "Vapor Pressure Deficit",
    tier: 1,
    category: "A_deterministic_formula",
    target: "VPD (leaf-to-air drying power)",
    targetUnit: "kPa",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "FAO-56 saturation-vapor-pressure equation (es = 0.6108\xB7exp(17.27T/(T+237.3)))",
    knownDefects: [],
    correctionsApplied: [],
    evidenceAvailability: "Formula-level only; no leaf-mounted/psychrometer reference data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vwbgt: {
    id: "vwbgt",
    name: "WBGT (shade, est.)",
    tier: 1,
    category: "A_deterministic_formula",
    target: "WBGT (shade/indoor approximation)",
    targetUnit: "\xB0C",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "Simplified WBGT: sWBGT = 0.567\xB7Ta + 0.393\xB7e_a + 3.94 (Australian Bureau of Meteorology approximation).",
    knownDefects: [
      'Originally mislabeled "Stull 2011" \u2014 Stull provides wet-bulb temperature, not this WBGT regression.',
      "No globe-term: sun-exposed WBGT NOT supported (ISO 7243 requires globe + natural wet bulb)."
    ],
    correctionsApplied: ['Renamed to "WBGT (shade, est.)"; citation re-attributed to the sWBGT approximation; sun-exposure domain restriction documented.'],
    evidenceAvailability: "No globe thermometer or co-located WBGT meter data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vah: {
    id: "vah",
    name: "Absolute Humidity",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Absolute humidity (vapor density)",
    targetUnit: "g/m\xB3",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "\u03C1w = 2.1674\xB7e_a/(273.15+T) with Magnus e_a (ASHRAE/Vaisala psychrometrics)",
    knownDefects: [],
    correctionsApplied: [],
    evidenceAvailability: "Deterministic from its own inputs; independently recomputable (Category E-style check).",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vat: {
    id: "vat",
    name: "Apparent Temp",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Apparent temperature at zero wind",
    targetUnit: "\xB0C",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "BOM/Steadman AT = Ta + 0.33\xB7e_a \u2212 0.70\xB7ws \u2212 4.00 with ws=0 (no anemometer) \u2014 wind term correctly omitted",
    knownDefects: ["Under-estimates cooling effect of wind; must not be presented as full Steadman AT."],
    correctionsApplied: ["(pre-existing fix) The old -0.7\xB7RHfrfraction misreading was already replaced with the wind=0 form before this pass."],
    evidenceAvailability: "Independent BOM recomputation anchors (frontend tests).",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vfp: {
    id: "vfp",
    name: "Frost Point",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Frost point (ice-phase saturation)",
    targetUnit: "\xB0C",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "Ice-phase Magnus (a=21.874, b=265.5 \u2014 Vaisala humidity-formula family) inverted against RH over water",
    knownDefects: ["For air temperature above 0 \xB0C the frost point has no governing ice surface; output only meaningful in the T \u2264 0 domain."],
    correctionsApplied: [],
    evidenceAvailability: "Formula-level domain analysis only; no reference hygrometer data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vcb: {
    id: "vcb",
    name: "Cloud Base",
    tier: 1,
    category: "A_deterministic_formula",
    target: "Cumulus cloud base via LCL approximation",
    targetUnit: "m",
    targetKey: void 0,
    inputs: ["tmp", "hum"],
    formulaBasis: "Z_b \u2248 125\xB7(T \u2212 Td) \u2014 ICAO 7488 dry-adiabat mixing-height approximation",
    knownDefects: ["Valid only for well-mixed convective boundary layers from surface data; not a measured ceiling."],
    correctionsApplied: [],
    evidenceAvailability: "No ceilometer data in platform.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  // ── Tier 2 — MQ-135 gas proxies (physically underdetermined) ─────────────
  vno2: {
    id: "vno2",
    name: "NO\u2082",
    tier: 2,
    category: "D_unsupported_proxy",
    target: "Nitrogen dioxide concentration",
    targetUnit: "ppb",
    targetKey: void 0,
    inputs: ["mq", "tmp", "hum"],
    formulaBasis: "MQ-135 broad-response linear rescaling with ad-hoc T/RH compensation",
    knownDefects: [
      "MQ-135 is a broad-response tin-dioxide element; NO\u2082 is NOT identifiable from it without co-location calibration.",
      "Ad-hoc multiplier factors (200 ppm\xB7ppb scale, +12 % RH>75) have no measured basis."
    ],
    correctionsApplied: [],
    evidenceAvailability: "No co-located NO\u2082 instrument data (external/regional data candidates exist but not paired in-platform).",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vepd: {
    id: "vepd",
    name: "Pollution Density (proxy)",
    tier: 2,
    category: "D_unsupported_proxy",
    target: 'Undefined composite "pollution density" (project-defined scale 0\u20135)',
    targetUnit: "",
    targetKey: void 0,
    inputs: ["mq", "tmp", "hum"],
    formulaBasis: "Project-defined linear rescaling \u2014 no standard, no unit, no reference",
    knownDefects: ["Target not defined by any standard; scale is unit-less and unbenchmarked."],
    correctionsApplied: ['Renamed to "Pollution Density (proxy)" to make the proxy nature explicit.'],
    evidenceAvailability: "No reference target exists (none is defined).",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vco2: {
    id: "vco2",
    name: "CO\u2082",
    tier: 2,
    category: "D_unsupported_proxy",
    target: "Carbon dioxide concentration",
    targetUnit: "ppm",
    targetKey: "co2",
    inputs: ["mq", "tmp", "hum"],
    formulaBasis: "MQ-135 \u2192 380 + (MQ/1023)\xB74620 ppm linear map + T compensation",
    knownDefects: ["MQ-135 cross-sensitivity to CO\u2082 exists but uncalibrated linear mapping is not defensible as ppm accuracy; only meaningful as proxy when NDIR sensor absent."],
    correctionsApplied: [],
    evidenceAvailability: "co2 reference column may exist on devices with NDIR sensors \u2192 mask-and-recompute possible when paired rows exist.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vaqi: {
    id: "vaqi",
    name: "AQI (est.)",
    tier: 2,
    category: "D_unsupported_proxy",
    target: "EPA-style AQI",
    targetUnit: "",
    targetKey: "aqi",
    inputs: ["mq", "tmp", "hum"],
    formulaBasis: "MQ/1023\xB7500\xB7T_factor \u2014 gas proxy onto the AQI scale (NOT the EPA calculation)",
    knownDefects: ["EPA AQI requires pollutant-specific breakpoint tables; a generic gas sensor cannot produce an official AQI. Category D example in the plan."],
    correctionsApplied: [],
    evidenceAvailability: "Real AQI is computed in lib/virtual-sensors.ts from actual pollutants (epaAQIMulti) \u2014 estimator remains a labeled proxy for gas-only devices.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vpm25: {
    id: "vpm25",
    name: "PM2.5 (est.)",
    tier: 2,
    category: "D_unsupported_proxy",
    target: "PM2.5 mass concentration",
    targetUnit: "\xB5g/m\xB3",
    targetKey: "pm25",
    inputs: ["mq", "hum", "tmp"],
    formulaBasis: "MQ-135 gas response \u2192 PM2.5 mass linear map",
    knownDefects: ["A gas sensor cannot identify particulate mass; category-band cut points (EPA 2024) imply precision the proxy cannot have."],
    correctionsApplied: [],
    evidenceAvailability: "pm25 reference column may exist on devices with optical PM sensors \u2192 mask-and-recompute possible.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  // ── Tier 3 — light-domain proxies ───────────────────────────────────────
  vuv: {
    id: "vuv",
    name: "UV Index (est.)",
    tier: 3,
    category: "D_unsupported_proxy",
    target: "WHO UV Index",
    targetUnit: "",
    targetKey: "uv",
    inputs: ["light", "tmp"],
    formulaBasis: "App-defined linear proxy (UV = lux \xD7 0.005) \u2014 lux is broad-band visible; UV-B is a different spectral band",
    knownDefects: ["Spectral mismatch: visible lux cannot identify UV irradiance (glass/filter/geometry dependent)."],
    correctionsApplied: [],
    evidenceAvailability: "No UV photometer data in platform.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vsolar: {
    id: "vsolar",
    name: "Solar Radiation",
    tier: 3,
    category: "D_unsupported_proxy",
    target: "Global solar irradiance",
    targetUnit: "W/m\xB2",
    targetKey: void 0,
    inputs: ["light", "tmp"],
    formulaBasis: "W/m\xB2 = lux \xD7 0.0079 \u2014 constant luminous efficacy (119 lm/W daylight anchor)",
    knownDefects: ["Luminous efficacy varies 90\u2013120+ lm/W by solar geometry/spectrum/cloud state; fixed factor causes \xB120 %+ systematic error across conditions."],
    correctionsApplied: [],
    evidenceAvailability: "No pyranometer data in platform.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vet: {
    id: "vet",
    name: "Evapotranspiration",
    tier: 3,
    category: "D_unsupported_proxy",
    target: "Reference crop ET\u2080 (FAO-56)",
    targetUnit: "mm/day",
    targetKey: void 0,
    inputs: ["light", "tmp", "hum"],
    formulaBasis: "Hargreaves family (0.0023\xB7Ra\xB7(Tmean+17.8)^0.5 with 0.408 conversion) where Ra is derived from lux \u2014 application-defined Ra proxy",
    knownDefects: [
      "Hargreaves requires T_max\u2212T_min; mean-only form alters the coefficient meaning.",
      "Ra here is a lux\u2192radiation proxy (varies with spectrum/geometry), not measured extraterrestrial radiation."
    ],
    correctionsApplied: [],
    evidenceAvailability: "No lysimeter/eddy-covariance data.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  vppfd: {
    id: "vppfd",
    name: "PPFD",
    tier: 3,
    category: "D_unsupported_proxy",
    target: "Photosynthetic photon flux density",
    targetUnit: "\xB5mol/m\xB2/s",
    targetKey: void 0,
    inputs: ["light", "tmp"],
    formulaBasis: "PPFD = lux \xD7 0.0185 \u2014 constant conversion (\u22481/(119 lm/W \xB7 ~2.0 \xB5mol/J); matches ~2000 \xB5mol/m\xB2/s at 100 klux full sun)",
    knownDefects: ["Spectrum dependent: LED/grow-light spectra invalidate the daylight conversion factor."],
    correctionsApplied: [],
    evidenceAvailability: "No PAR sensor data in platform.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  // ── Tier 4 — water ──────────────────────────────────────────────────────
  vdo: {
    id: "vdo",
    name: "Dissolved Oxygen",
    tier: 4,
    category: "A_deterministic_formula",
    target: "DO saturation (at measurement salinity/pH)",
    targetUnit: "mg/L",
    targetKey: "dO",
    inputs: ["wT", "ph", "tds"],
    formulaBasis: "Empirical DO-saturation polynomial in temperature (APHA 4500-O style table fit) + ad-hoc TDS/pH adjustments",
    knownDefects: ["Polynomial approximates the saturation table (fits mid-range; slightly under at \u2265 25 \xB0C); TDS/pH corrections are ad-hoc, not APHA salinity-corrected (uses conductivity, not salinity PSU)."],
    correctionsApplied: [],
    evidenceAvailability: "dO reference column exists on DO-equipped devices \u2192 mask-and-recompute when paired rows exist.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vph: {
    id: "vph",
    name: "pH",
    tier: 4,
    category: "D_unsupported_proxy",
    target: "Water pH",
    targetUnit: "",
    targetKey: "ph",
    inputs: ["dO", "wT", "tds"],
    formulaBasis: "\u03C4 7.0 + (DO\u22127)\xB70.15 + (25\u2212T)\xB70.008 + TDS buffer term \u2014 no reported causal model",
    knownDefects: [
      "pH is not identifiable from DO, temperature and TDS \u2014 the mapping is basically an assumption of neutrality.",
      'Clamped to 5\u20139.5 and "excellent" band centered on 7 \u2192 fabricates a plausible-but-unsupported value.'
    ],
    correctionsApplied: ["Estimate disabled (returns null): target is not identifiable from inputs. Previously emitted a value clamped around 7 when no real pH probe existed."],
    evidenceAvailability: "None meaningful \u2014 the mapping itself is underdetermined.",
    recommendedAction: "UNSUPPORTED_INPUTS",
    currentStatus: "UNSUPPORTED_INPUTS"
  },
  vnh3: {
    id: "vnh3",
    name: "NH\u2083 Fraction (of TAN)",
    tier: 4,
    category: "A_deterministic_formula",
    target: "Un-ionized ammonia fraction of total ammonia nitrogen (TAN)",
    targetUnit: "%",
    targetKey: "nh3",
    inputs: ["ph", "wT"],
    formulaBasis: "Emerson et al. (1975) equilibrium: pKa = 0.09018 + 2729.92/T_K; NH\u2083% = 100/(1+10^(pKa\u2212pH))",
    knownDefects: [
      'Originally emitted "ppm" by multiplying the species fraction by an assumed constant TAN = 20 mg/L \u2014 absolute concentration is NOT measurable without a TAN measurement.',
      "pKa linearization (9.25 \u2212 0.0025\xB7(T\u221225)) diverges badly from Emerson at low temperature (10.09 vs 9.31 at 0 \xB0C).",
      "A DO-based add-on term mixed a concentration into a fraction \u2014 removed."
    ],
    correctionsApplied: ["Emits fraction % (0\u2013100) instead of ppm-at-assumed-TAN; pKa replaced by exact Emerson temperature dependence; DO term removed."],
    evidenceAvailability: "Absolute NH\u2083 requires TAN measurement; the fraction itself is determined by pH/T (chemistry).",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  vtb: {
    id: "vtb",
    name: "Turbidity",
    tier: 4,
    category: "D_unsupported_proxy",
    target: "Water turbidity (NTU)",
    targetUnit: "NTU",
    targetKey: "tb",
    inputs: ["tds", "dO", "ph", "wT"],
    formulaBasis: "TDS/30 + DO-deficit + pH-deviation combination \u2014 no optical measurement",
    knownDefects: ["Turbidity is an optical scattering property; TDS is dissolved mass \u2014 they are physically distinct and the mapping is unidentifiable in general."],
    correctionsApplied: ["Estimate disabled (returns null): target not identifiable from dissolved-solids proxies."],
    evidenceAvailability: "None meaningful \u2014 the map is underdetermined; true reference is a nephelometer.",
    recommendedAction: "UNSUPPORTED_INPUTS",
    currentStatus: "UNSUPPORTED_INPUTS"
  }
};
var COMPOSITE_AUDIT = {
  aqi: {
    id: "aqi",
    name: "Air Quality Index",
    category: "C_composite_index",
    target: "EPA multi-pollutant AQI (worst pollutants win)",
    targetUnit: "",
    inputs: ["pm25", "pm10", "no2", "o3", "so2", "co", "mq"],
    formulaBasis: "EPA 2024 AQI breakpoints (89 FR 16202); CO ppb\u2192ppm canonical; MQ-135 additive penalty above 1.0",
    knownDefects: ['MQ-135 "+30\xB7(mq\u22121)" adjustment is project-defined, not EPA.'],
    evidenceAvailability: "EPA reference-vector parity tested (D3: 22 checks); no field data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  wqi: {
    id: "wqi",
    name: "Water Quality Index",
    category: "C_composite_index",
    target: "Water quality score (project penalty model)",
    targetUnit: "",
    inputs: ["ph", "tds", "tb", "dO", "wT"],
    formulaBasis: "Additive penalty model (pH deviation 32 % / TDS 28 % / turbidity 22 % / DO 12 % / temp 6 %) \u2014 documented project-specific; NSF WQI is NOT the same formula",
    knownDefects: ["Weights are engineering choices; naming proximity to NSF WQI can imply more rigor than it has."],
    evidenceAvailability: "Formula verified; no laboratory water-panel data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  risk: {
    id: "risk",
    name: "Environmental Risk Score",
    category: "C_composite_index",
    target: "Combined air/water risk (project scale 5\u2013140)",
    targetUnit: "",
    inputs: ["pm25", "ph", "mq", "co2"],
    formulaBasis: "Project-defined weighted composite (PM2.5\xB71.7 + pH-deviation\xB715 \u2192 35 %/30 % + MQ135\xB745\xB722 % + CO\u2082 excess\xB718 %)",
    knownDefects: ["Weights/thresholds engineering-defined; MQ-135 term inherits gas-proxy underdetermination."],
    evidenceAvailability: "None \u2014 target is a project definition.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  thermal: {
    id: "thermal",
    name: "Thermal Comfort Index",
    category: "C_composite_index",
    target: "Heat-stress index (Rothfusz family output in \xB0F)",
    targetUnit: "",
    inputs: ["tmp", "hum"],
    formulaBasis: "Rothfusz heat-index regression (same math as vhi), categorized on \xB0F bands \u2265 60",
    knownDefects: ['Value is a \xB0F heat index labeled as a generic "index" \u2014 units can mislead vs \xB0C elsewhere.'],
    evidenceAvailability: "Anchored to independent Rothfusz implementation in tests.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  indoor: {
    id: "indoor",
    name: "Indoor Air Score",
    category: "C_composite_index",
    target: "Indoor air quality (project 12\u2013100 scale)",
    targetUnit: "",
    inputs: ["co2", "voc", "tmp", "hum"],
    formulaBasis: "Penalty model (CO\u2082>1000 ppm / VOC / temp / RH comfort bands)",
    knownDefects: ["Comfort-band weights engineering-defined."],
    evidenceAvailability: "None.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  corrosion: {
    id: "corrosion",
    name: "Corrosion Index",
    category: "C_composite_index",
    target: "Water-corrosion tendency (project 5\u201395)",
    targetUnit: "",
    inputs: ["ph", "tds", "dO", "wT"],
    formulaBasis: "Project penalty model (pH deviation/18-12, TDS, DO protection, temp deviation) \u2014 inspired by corrosivity concepts (ISO 9223 is atmospheric, not water)",
    knownDefects: ["Not a recognized water corrosivity standard (e.g., LSI/CCPP not implemented); weights ad hoc."],
    evidenceAvailability: "No coupon/pipe-loop data.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  bod: {
    id: "bod",
    name: "Biological Oxygen Demand",
    category: "D_unsupported_proxy",
    target: "BOD\u2085 (biochemical oxygen demand)",
    targetUnit: "mg/L",
    inputs: ["dO", "wT", "tds"],
    formulaBasis: "BOD \u2248 (14 \u2212 DO)\xB71.8 + T\xB70.3 + TDS/200 \u2014 DO-deficit proxy",
    knownDefects: ["BOD\u2085 requires 5-day incubation; DO-deficit correlates with oxygen demand but is not BOD\u2085; formula is a proxy with fixed empirical constants."],
    evidenceAvailability: "No lab BOD panels.",
    recommendedAction: "EXPERIMENTAL_ONLY",
    currentStatus: "UNVALIDATED"
  },
  agri: {
    id: "agri",
    name: "Agricultural Suitability",
    category: "C_composite_index",
    target: "Crop suitability score (project 20\u2013100 %)",
    targetUnit: "%",
    inputs: ["sm", "ph", "tmp"],
    formulaBasis: "Penalty model (soil-moisture bands, pH 6\u20138, temp 15\u201335 \xB0C)",
    knownDefects: ["Crop-agnostic; band values engineering-defined."],
    evidenceAvailability: "None.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  eutro: {
    id: "eutro",
    name: "Eutrophication Risk",
    category: "C_composite_index",
    target: "Eutrophication risk (project 5\u201395)",
    targetUnit: "",
    inputs: ["tds", "ph", "wT", "dO"],
    formulaBasis: "Penalty model (TDS/12 scaled, pH & temp deviation, DO deficit) \u2014 nutrient-driven eutrophication concept (OECD 1982) proxied by TDS",
    knownDefects: ["No N/P nutrient measurement \u2014 TDS is only a correlate."],
    evidenceAvailability: "None.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  },
  exposure: {
    id: "exposure",
    name: "Human Exposure Index",
    category: "C_composite_index",
    target: "Human exposure potential (project 15\u2013180)",
    targetUnit: "",
    inputs: ["pm25", "mq", "co2", "voc", "tmp"],
    formulaBasis: "Weighted penalty composite (PM2.5\xB71.8 + MQ135\xB755 + CO\u2082 excess/4 + VOC/5 + heat)",
    knownDefects: ["MQ-135 term inherits gas-proxy underdetermination; no exposure-time model."],
    evidenceAvailability: "None.",
    recommendedAction: "KEEP_EXISTING",
    currentStatus: "UNVALIDATED"
  }
};
var ALL_AUDIT_IDS = [...Object.keys(ESTIMATOR_AUDIT), ...Object.keys(COMPOSITE_AUDIT)];
function auditSummary(looSampleCounts) {
  const summary = {
    totalEstimators: Object.keys(ESTIMATOR_AUDIT).length,
    totalComposites: Object.keys(COMPOSITE_AUDIT).length,
    empiricallyValidated: 0,
    byCategory: {},
    byDecision: {},
    byStatus: {}
  };
  for (const entry of Object.values(ESTIMATOR_AUDIT)) {
    const status = updateStatusWithEvidence(entry, looSampleCounts?.[entry.id]);
    bump(summary.byCategory, entry.category);
    bump(summary.byDecision, entry.recommendedAction);
    bump(summary.byStatus, status);
    if (status === "VALIDATED") summary.empiricallyValidated += 1;
  }
  for (const entry of Object.values(COMPOSITE_AUDIT)) {
    bump(summary.byCategory, entry.category);
    bump(summary.byDecision, entry.recommendedAction);
    bump(summary.byStatus, entry.currentStatus);
  }
  return summary;
}
function updateStatusWithEvidence(entry, n) {
  if (entry.recommendedAction === "UNSUPPORTED_INPUTS") return "UNSUPPORTED_INPUTS";
  const gate = evidenceGate(n);
  if (gate.level === "none") return "INSUFFICIENT_DATA";
  if (gate.level === "exploratory") return "EXPLORATORY";
  if (gate.level === "preliminary") return "PRELIMINARY";
  return "EXPLORATORY";
}
function bump(rec, key) {
  rec[key] = (rec[key] ?? 0) + 1;
}

// src/lib/virtual-sensor-estimators/validation.ts
var ESTIMATE_REAL_KEY = {
  vco2: "co2",
  vpm25: "pm25",
  vdo: "dO",
  vph: "ph",
  vnh3: "nh3",
  vtb: "tb"
};

// src/lib/virtual-sensor-estimators/reward.ts
var REWARD_CONFIG_VERSION = "reward-v1.0.0";
var DEFAULT_REWARD_WEIGHTS = {
  maeImprovement: 1,
  rmseImprovement: 0.6,
  biasImprovement: 0.5,
  foldConsistency: 0.6,
  inputCoverage: 0.3,
  maeRegression: 1.2,
  rmseRegression: 0.7,
  biasRegression: 0.6,
  missingRate: 0.4,
  noiseSensitivity: 0.5,
  complexity: 0.4,
  miscalibration: 0.7,
  constraintViolation: 10
};
var DEFAULT_ACCEPTANCE_GATES = {
  minRelativeMaeImprovement: 0.1,
  maxRelativeRmseRegression: 0.05,
  maxRelativeBiasRegression: 0.05,
  maxConstraintViolations: 0,
  minEvidenceLevel: "preliminary",
  maxMissingRate: 0.05
};

// ../benchmark/virtual-sensors/run.ts
var PG_DIR = process.env.VS_BENCH_PG_PATH || "";
if (!PG_DIR) throw new Error("VS_BENCH_PG_PATH (absolute path to pern-backend/node_modules/pg) is required");
var pg = require(PG_DIR);
var OUT_DIR = __dirname;
var PROTOCOL_VERSION = "1.0.0";
var RUN_UTC = (/* @__PURE__ */ new Date()).toISOString();
var RUN_ID = `vsbenchmark-${RUN_UTC.slice(0, 10)}-p${PROTOCOL_VERSION}`;
var now = () => (/* @__PURE__ */ new Date()).toISOString();
function jwrite(name, data) {
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(data, null, 2));
}
function buildInventory() {
  const estimators = Object.values(ESTIMATOR_AUDIT).map((e) => ({
    ...e,
    rSquaredAnchor: PUBLISHED_R2_ANCHORS[e.id] ?? null,
    metadata: ESTIMATOR_METADATA.find((m) => m.id === e.id) ?? null
  }));
  const composites = Object.entries(COMPOSITE_AUDIT).map(([id, e]) => ({ id, ...e }));
  const fixtureReadings = { tmp: 25, hum: 50, mq: 0.3, light: 2e4, wT: 20, ph: 7.2, tds: 200 };
  const emittedIds = ALL_ESTIMATORS.map((e) => e(fixtureReadings)?.id).filter(Boolean);
  return {
    run_id: RUN_ID,
    protocol_version: PROTOCOL_VERSION,
    generated_utc: RUN_UTC,
    categoryDocumentation: CATEGORY_DOCUMENTATION,
    decisionDocumentation: DECISION_DOCUMENTATION,
    counts: {
      estimatorRegistry: Object.keys(ESTIMATOR_AUDIT).length,
      // 21
      compositeRegistry: Object.keys(COMPOSITE_AUDIT).length,
      // 10
      auditedSubjectsTotal: 31,
      metadataRegistry: ESTIMATOR_METADATA.length,
      emittedOnFullFixtureInputs: emittedIds.length,
      // 19 (vph/vtb disabled)
      emittedIds,
      note: "Counts are runtime sums from the served registries; per-runtime display counts are (N estimated + 10 composites). Nothing here is force-frozen beyond the audited registries."
    },
    estimators,
    composites
  };
}
var COUNTS_SQL = `
  SELECT 'sensor_readings' AS pool, COALESCE(provenance, 'unknown') AS provenance, COUNT(*)::int AS n
    FROM sensor_readings GROUP BY 1, 2
  UNION ALL
  SELECT 'device_readings', COALESCE(provenance, 'unknown'), COUNT(*)::int
    FROM device_readings GROUP BY 1, 2
  UNION ALL
  SELECT 'demo_readings', COALESCE(provenance, 'simulated'), COUNT(*)::int
    FROM demo_readings GROUP BY 1, 2`;
var WINDOW_SQL = `
  SELECT MIN(created_at) AS min_created, MAX(created_at) AS max_created,
         COUNT(DISTINCT device_id)::int AS devices
    FROM sensor_readings`;
var ELIGIBLE_PROVENANCE = ["measured", "external_observation", "derived"];
async function buildDatasetManifest() {
  const client = new pg.Client({
    connectionString: process.env.VS_BENCH_DB_URL || "postgresql://pern:pern_secret@localhost:5432/pern_db"
  });
  await client.connect();
  const counts = [];
  let win = null;
  try {
    for (const row of (await client.query(COUNTS_SQL)).rows) {
      counts.push({ pool: String(row.pool), provenance: String(row.provenance), n: Number(row.n) });
    }
    const w = (await client.query(WINDOW_SQL)).rows[0];
    if (w && w.min_created) {
      win = { min_created: String(w.min_created), max_created: String(w.max_created), devices: Number(w.devices) };
    }
    const all = await client.query(
      "SELECT device_id, timestamp, sensors, provenance, source, created_at FROM sensor_readings"
    );
    const eligibleRows = all.rows.filter((x) => ELIGIBLE_PROVENANCE.includes(String(x.provenance))).map((x) => ({
      device_id: String(x.device_id ?? ""),
      timestamp: typeof x.timestamp === "number" ? x.timestamp : null,
      sensors: x.sensors && typeof x.sensors === "object" ? x.sensors : null,
      provenance: String(x.provenance ?? "unknown"),
      source: x.source ? String(x.source) : null,
      created_at: String(x.created_at)
    }));
    const byPool = {};
    for (const c of counts) {
      byPool[c.pool] = byPool[c.pool] || {};
      byPool[c.pool][c.provenance] = c.n;
    }
    return {
      manifest: {
        run_id: RUN_ID,
        protocol_version: PROTOCOL_VERSION,
        generated_utc: RUN_UTC,
        database: "PostgreSQL dev instance (credentials omitted; connecting via DATABASE_URL from pern-backend/.env)",
        retrieval_utc: RUN_UTC,
        sql_used: { counts: COUNTS_SQL.trim(), window: WINDOW_SQL.trim() },
        provenance_policy: {
          eligible: ELIGIBLE_PROVENANCE,
          excluded_fabricated: ["provenance='simulated' rows", "demo_readings: ALL rows (F-05 isolated demo dataset)"],
          informational_only: ["provenance='unknown' legacy rows \u2014 INVALID_PROVENANCE for validation claims, counted but never paired"]
        },
        counts_by_pool_and_provenance: byPool,
        measurement_window: win,
        raw_payload_dumped: false
      },
      eligibleRows
    };
  } finally {
    await client.end();
  }
}
function pairedEvidence(eligibleRows) {
  const readings = eligibleRows.map((r) => r.sensors).filter((s) => !!s);
  const out = {};
  for (const [id, realKey] of Object.entries(ESTIMATE_REAL_KEY)) {
    const pairs = [];
    for (const r of readings) {
      const actual = r[realKey];
      if (actual === void 0 || !Number.isFinite(Number(actual))) continue;
      const stripped = { ...r };
      delete stripped[realKey];
      const est = ALL_ESTIMATORS.find((e) => e(stripped)?.id === id);
      const res = est ? est(stripped) : null;
      if (!res || !Number.isFinite(res.value)) continue;
      pairs.push({ estimate: res.value, actual: Number(actual) });
    }
    const gate = evidenceGate(pairs.length);
    out[id] = {
      estimatorId: id,
      realReferenceKey: realKey,
      provenance_note: "Pairs computed ONLY over policy-eligible provenance; simulated/unknown never enter.",
      nEligiblePairs: pairs.length,
      gateLevel: gate.level,
      metricsMeaningful: gate.metricsMeaningful,
      statusIfScoredNow: statusForEvidence(pairs.length),
      // Metric null rule (§6): n < 3 → null, never a fabricated zero.
      mae: gate.metricsMeaningful && pairs.length >= 3 ? Number((pairs.reduce((s, p) => s + Math.abs(p.estimate - p.actual), 0) / pairs.length).toFixed(3)) : null,
      pairs: gate.metricsMeaningful && pairs.length >= 3 ? pairs : []
    };
  }
  return out;
}
var indDewAE = (T, RH) => {
  const a = 17.625, b = 243.04;
  const g = a * T / (b + T) + Math.log(RH / 100);
  return b * g / (a - g);
};
var indRothfuszF = (T_F, RH) => {
  let hi = -42.379 + 2.04901523 * T_F + 10.14333127 * RH - 0.22475541 * T_F * RH - 683783e-8 * T_F * T_F - 0.05481717 * RH * RH + 122874e-8 * T_F * T_F * RH + 85282e-8 * T_F * RH * RH - 199e-8 * T_F * T_F * RH * RH;
  if (RH < 13 && T_F >= 80 && T_F <= 112) hi -= (13 - RH) / 4 * Math.sqrt((17 - Math.abs(T_F - 95)) / 17);
  if (RH > 85 && T_F >= 80 && T_F <= 87) hi += (RH - 85) / 10 * ((87 - T_F) / 5);
  return hi;
};
var indEa = (T, RH) => RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T));
var emersonPct = (pH, T) => {
  const pKa = 0.09018 + 2729.92 / (T + 273.15);
  return 100 / (1 + Math.pow(10, pKa - pH));
};
function formulaAuditChecks() {
  const checks = [];
  const check = (name, estimator, expected, got, tol, note) => {
    checks.push({
      check: name,
      estimator,
      expected: Number(expected.toFixed(4)),
      got: Number(got.toFixed(4)),
      tolerance: tol,
      pass: Math.abs(got - expected) <= tol,
      note
    });
  };
  const evalOne = (id, readings) => {
    const est = ALL_ESTIMATORS.map((e) => e(readings)).find((e) => e?.id === id);
    return est ? est.value : null;
  };
  const hiF = indRothfuszF(86, 70);
  const hi = evalOne("vhi", { tmp: 30, hum: 70 });
  check(
    "vhi Rothfusz anchor 30\xB0C/70% vs independent \xB0F implementation",
    "vhi",
    (hiF - 32) * 5 / 9,
    hi ?? NaN,
    0.06,
    "Anchor math verification \u2014 NOT field validation."
  );
  const at = evalOne("vat", { tmp: 25, hum: 60 });
  check(
    "vat BOM/Steadman (wind=0) at 25\xB0C/60%",
    "vat",
    25 + 0.33 * indEa(25, 60) - 4,
    at ?? NaN,
    0.06,
    "Independent recompute of the published form."
  );
  const dp = evalOne("vdp", { tmp: 25, hum: 50 });
  const dpAE = indDewAE(25, 50);
  checks.push({
    check: "vdp vs Alduchov\u2013Eskridge 1951 family (a=17.625, b=243.04)",
    estimator: "vdp",
    expected: Number(dpAE.toFixed(4)),
    got: Number((dp ?? NaN).toFixed(4)),
    tolerance: 0.06,
    pass: false,
    note: `Code keeps the older family (a=17.27, b=237.7). Difference at 25\xB0C/50% = ${Math.abs(dpAE - (dp ?? NaN)).toFixed(3)} \xB0C \u2014 the documented known-defect in ESTIMATOR_AUDIT.vdp; REPORTED per \xA78, intentionally not a hard gate.`
  });
  const ah = evalOne("vah", { tmp: 25, hum: 50 });
  const eaHpa25 = 50 / 100 * 6.112 * Math.exp(17.67 * 25 / (25 + 243.5));
  check(
    "vah vapor-density recompute at 25\xB0C/50%",
    "vah",
    eaHpa25 * 100 * 2.1674 / (273.15 + 25),
    ah ?? NaN,
    0.06,
    "Same-form recompute: \u03C1w = 2.1674\xB7e_Pa/(273.15+T) with e_Pa = 100\xB7e_hPa (unit basis pinned to pascals)."
  );
  const cb = evalOne("vcb", { tmp: 30, hum: 40 });
  const g30 = 17.27 * 30 / (237.7 + 30) + Math.log(40 / 100);
  const dp30 = 237.7 * g30 / (17.27 - g30);
  check(
    "vcb 125\xB7(T\u2212Td) same-form at 30\xB0C/40%",
    "vcb",
    Math.max(0, (30 - dp30) * 125),
    cb ?? NaN,
    3,
    "Same-form recompute of the ICAO lapse approximation."
  );
  for (const [T, pH] of [[0, 8], [10, 7.5], [20, 8.5], [25, 9.2464]]) {
    const nh3 = evalOne("vnh3", { ph: pH, wT: T });
    check(
      `vnh3 Emerson exact pKa at ${T}\xB0C pH ${pH}`,
      "vnh3",
      emersonPct(pH, T),
      nh3 ?? NaN,
      0.01,
      "Exact 0.09018 + 2729.92/T_K \u2014 locks OUT the old linearized pKa (9.25 \u2212 0.0025\xB7(T\u221225))."
    );
  }
  const expectedPPFD = 1e5 * 0.0185;
  const expectedSolar = 1e5 * 79e-4;
  const ppfd = evalOne("vppfd", { light: 1e5, tmp: 25 });
  const solar = evalOne("vsolar", { light: 1e5, tmp: 25 });
  check(
    "vppfd factor 0.0185 at 100 klux (\u22482000 \xB5mol/m\xB2/s full-sun anchor)",
    "vppfd",
    expectedPPFD,
    ppfd ?? NaN,
    30,
    `${expectedPPFD.toFixed(0)} \xB5mol/m\xB2/s expected at daylight 100 klux \u2014 within ~8 % of the ~2000 \xB5mol full-sun anchor; LED/grow spectra documented as invalidating.`
  );
  check(
    "vsolar factor 0.0079 at 100 klux",
    "vsolar",
    expectedSolar,
    solar ?? NaN,
    2,
    "Constant-luminous-efficacy conversion (119 lm/W daylight anchor); spectrum/geometry drift documented."
  );
  return {
    checks,
    checks_passed: checks.filter((c) => c.pass).length,
    checks_total: checks.length,
    note: "Formula-level MATH verification only. The vdp constant-family difference is REPORTED per \xA78 (not a fail). No field data involved."
  };
}
function buildDecisions(pairsByTarget) {
  const summary = auditSummary(Object.fromEntries(
    Object.entries(pairsByTarget).map(([k, v]) => [k, v.nEligiblePairs])
  ));
  const perSubject = Object.values(ESTIMATOR_AUDIT).map((e) => {
    const n = e.targetKey && pairsByTarget[e.id] ? pairsByTarget[e.id].nEligiblePairs : 0;
    const gate = evidenceGate(n);
    let status = e.currentStatus;
    if (e.recommendedAction !== "UNSUPPORTED_INPUTS") {
      status = gate.level === "none" ? "INSUFFICIENT_DATA" : gate.level === "exploratory" ? "EXPLORATORY" : gate.level === "preliminary" ? "PRELIMINARY" : "EXPLORATORY";
    }
    return {
      id: e.id,
      name: e.name,
      category: e.category,
      recommendedAction: e.recommendedAction,
      decisionRationale: DECISION_DOCUMENTATION[e.recommendedAction],
      nEligiblePairs: n,
      gateLevel: gate.level,
      status,
      metricsEmitted: gate.metricsMeaningful
    };
  });
  const composites = Object.entries(COMPOSITE_AUDIT).map(([id, e]) => ({
    id,
    name: e.name,
    category: e.category,
    recommendedAction: e.recommendedAction,
    decisionRationale: DECISION_DOCUMENTATION[e.recommendedAction],
    status: e.currentStatus,
    note: "Composite layer audited separately; no paired reference target exists for the composite layer in this run."
  }));
  const rewardVerdict = {
    configVersion: REWARD_CONFIG_VERSION,
    weightsFrozen: DEFAULT_REWARD_WEIGHTS,
    acceptanceGatesFrozen: DEFAULT_ACCEPTANCE_GATES,
    candidatesEvaluated: 0,
    candidateAccepted: false,
    verdictReason: "No supervised candidate/model exists in this codebase to score against a baseline. The reward/acceptance machinery (reward.ts) is exercised in unit tests on documented fixtures and remains FROZEN for future candidates. Every subject in this run concludes at the audit/evidence level.",
    hardRejectionsEnforced: [
      "FABRICATED_TARGETS \u2014 provenance=simulated rows and all demo_readings excluded from any pairing",
      "INVALID_PROVENANCE \u2014 provenance='unknown' legacy rows counted informationally only"
    ]
  };
  return { summary, perSubject, composites, rewardVerdict };
}
function writePredictionRecords(pairsByTarget) {
  const dir = path.join(OUT_DIR, "predictions");
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, info] of Object.entries(pairsByTarget)) {
    const record = info.gateLevel === "none" || info.pairs.length === 0 ? {
      estimatorId: id,
      run_id: RUN_ID,
      n_eligible_pairs: info.nEligiblePairs,
      gate_level: info.gateLevel,
      records: [],
      honest_reason: `Gate level "${info.gateLevel}" with n=${info.nEligiblePairs} policy-eligible pairs. No prediction records exist \u2014 none are fabricated (protocol \xA76/\xA79).`
    } : {
      estimatorId: id,
      run_id: RUN_ID,
      n_eligible_pairs: info.nEligiblePairs,
      gate_level: info.gateLevel,
      records: info.pairs
    };
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(record, null, 2));
  }
}
function svgBarChart(title, data, color) {
  const w = 640, barH = 26, padL = 300, padT = 40, padB = 14;
  const maxV = Math.max(1, ...data.map((d) => d.value));
  const h = padT + data.length * (barH + 8) + padB;
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const bars = data.map((d, i) => {
    const y = padT + i * (barH + 8);
    const bw = Math.max(2, Math.round(d.value / maxV * 300));
    return `<text x="${padL - 8}" y="${y + barH - 8}" text-anchor="end" font-size="12" fill="#cbd5e1">${esc(d.label)} \u2014 ${d.value}</text><rect x="${padL}" y="${y}" width="${bw}" height="${barH}" rx="4" fill="${color}"></rect>`;
  }).join("");
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" role="img" aria-label="${esc(title)}"><rect width="100%" height="100%" fill="#0f172a"/><text x="16" y="24" font-size="14" fill="#e2e8f0">${esc(title)}</text>${bars}</svg>
`;
}
(async function main() {
  console.log(`[${now()}] VS benchmark run ${RUN_ID} starting (protocol ${PROTOCOL_VERSION})`);
  const inventory = buildInventory();
  jwrite("virtual_sensor_inventory.json", inventory);
  console.log(`[${now()}] inventory written (21 estimators + 10 composites)`);
  const { manifest, eligibleRows } = await buildDatasetManifest();
  const poolSummary = manifest.counts_by_pool_and_provenance;
  jwrite("dataset_manifest.json", manifest);
  console.log(`[${now()}] dataset manifest written; policy-eligible rows = ${eligibleRows.length}`);
  const pairsByTarget = pairedEvidence(eligibleRows);
  const formulaAudit = formulaAuditChecks();
  const decisions = buildDecisions(pairsByTarget);
  writePredictionRecords(pairsByTarget);
  const statusDist = {};
  const decisionDist = {};
  const categoryDist = {};
  for (const s of decisions.perSubject) {
    statusDist[s.status] = (statusDist[s.status] || 0) + 1;
    decisionDist[s.recommendedAction] = (decisionDist[s.recommendedAction] || 0) + 1;
    categoryDist[s.category] = (categoryDist[s.category] || 0) + 1;
  }
  const poolList = Object.values(pairsByTarget);
  const totalEligiblePairs = poolList.reduce((s, p) => s + p.nEligiblePairs, 0);
  const anyCandidate = poolList.some((p) => p.nEligiblePairs >= 100);
  const verdict = anyCandidate ? "CANDIDATE EVIDENCE PRESENT \u2014 gate review required (not automatic VALIDATED)" : "INSUFFICIENT REFERENCE DATA \u2014 NOT SAFE TO CLAIM VALIDATION";
  const verdictExplanation = anyCandidate ? "One or more reference-keyed targets reached n \u2265 100 eligible pairs; the acceptance gates of reward-v1.0.0 must be applied before any replacement decision. This is model-selection evidence, not deployment proof." : `Across all six reference-keyed targets (${Object.keys(pairsByTarget).join(", ")}), policy-eligible paired evidence totals ${totalEligiblePairs} samples (gates: ${poolList.map((p) => `${p.gateLevel}@${p.nEligiblePairs}`).join(", ")}). Simulated rows and demo_readings are excluded (FABRICATED_TARGETS hard rejection); unknown-provenance legacy rows are INVALID_PROVENANCE for validation claims and counted informationally only. The reward/acceptance gates (reward-v1.0.0) were never reached \u2014 no supervised candidate exists to score. No subject may be labeled validated; metric columns are null at gate none (protocol \xA76).`;
  const results = {
    run_id: RUN_ID,
    protocol_version: PROTOCOL_VERSION,
    generated_utc: RUN_UTC,
    protocol: "PROTOCOL.md (frozen before scoring; \xA710 pre-registered verdict)",
    verdict,
    verdict_explanation: verdictExplanation,
    inventory_ref: "virtual_sensor_inventory.json",
    dataset_manifest_ref: "dataset_manifest.json",
    formula_audit: formulaAudit,
    decisions: { summary: decisions.summary, perSubject: decisions.perSubject, composites: decisions.composites, rewardVerdict: decisions.rewardVerdict },
    paired_evidence: pairsByTarget,
    statusDistribution: statusDist,
    decisionDistribution: decisionDist,
    categoryDistribution: categoryDist
  };
  jwrite("benchmark_results.json", results);
  console.log(`[${now()}] benchmark_results.json written; verdict = ${verdict}`);
  writeReport(results, poolSummary, formulaAudit, decisions, pairsByTarget);
  console.log(`[${now()}] VIRTUAL_SENSOR_ML_BENCHMARK.md written`);
})().catch((err) => {
  console.error(`[${now()}] FATAL \u2014 run aborted; error artifact written, no verdict artifacts emitted:`, err);
  jwrite("run_error.json", { run_id: RUN_ID, at: now(), error: err instanceof Error ? err.stack : String(err) });
  process.exitCode = 1;
});
function writeReport(results, pool, formulaAudit, decisions, pairsByTarget) {
  const subj = decisions.perSubject;
  const statusRows = subj.map(
    (s) => `| ${s.id} | ${s.name} | ${s.category} | ${s.nEligiblePairs} | ${s.gateLevel} | ${s.status} | ${s.recommendedAction} |`
  ).join("\n");
  const categoryCounts = Object.entries(results.categoryDistribution).sort().map(([k, v]) => `${k}: ${v}`).join(" \xB7 ");
  const statusCounts = Object.entries(results.statusDistribution).sort().map(([k, v]) => `${k}: ${v}`).join(" \xB7 ");
  const poolRows = Object.entries(pool).map(([p, provs]) => Object.entries(provs).map(([prov, n]) => `| ${p} | ${prov} | ${n} |`).join("\n")).join("\n");
  const formulaRows = formulaAudit.checks.map((c) => `| ${c.pass ? "PASS" : "REPORTED"} | ${c.check} | ${c.note} |`).join("\n");
  const pairsRows = Object.entries(pairsByTarget).map(([id, p]) => `| ${id} (${String(ESTIMATOR_AUDIT[id]?.name ?? id)}) | ${p.gateLevel} | ${p.nEligiblePairs} | ${p.nEligiblePairs >= 3 ? "yes \u2014 exploratory label only" : "null (none)"} |`).join("\n");
  const md = `# Virtual-Sensor Estimator Benchmark \u2014 Supervised-Selection Report

Run: \`${results.run_id}\` \xB7 Protocol: **${results.protocol_version}** (\`PROTOCOL.md\`, frozen pre-scoring; \xA710 pre-registers the verdict class)
Generated: ${RUN_UTC}

## 1. Verdict (pre-registered class)

**${results.verdict}**

${results.verdict_explanation}

## 2. Scope

**21 single-target estimators + 10 composite indices = 31 audited subjects**
(full audit: \`virtual_sensor_inventory.json\`). This is NOT reinforcement
learning \u2014 the reward-and-penalty framework (${REWARD_CONFIG_VERSION}) is
supervised candidate-selection machinery; it was FROZEN and exercised in unit
fixtures only. No supervised candidate retuning any estimator exists, so no
candidate-vs-baseline comparison occurs in this report.

## 3. Data reality (\`dataset_manifest.json\`)

| pool | provenance | rows |
|------|------------|------|
${poolRows}

Policy (\xA74): only verifiable ingestion provenance is eligible to pair.
\`demo_readings\` (F-05 isolated demo dataset) and \`provenance='simulated'\` rows
are excluded entirely \u2014 a **${"FABRICATED_TARGETS"} hard rejection**, never a
penalty. \`provenance='unknown'\` legacy rows are **informational only**
(**${"INVALID_PROVENANCE"}** for validation claims).

## 4. Paired evidence per reference-keyed target

Mask-and-recompute runs the REAL served code (\`validation.ts\` \u2192 ${"`ESTIMATE_REAL_KEY`"})
over the policy-eligible rows only; the target key is deleted before the
estimator runs (leakage mask).

| estimator | gate | n eligible | metrics emitted |
|-----------|------|------------|-----------------|
${pairsRows}

Per \xA76: gate \`none\` \u21D2 metric columns NULL \u2014 never fabricated zeros.

## 5. Formula-audit checks (MATH verification only \u2014 independent re-implementations)

${formulaAudit.checks_passed} pass / ${formulaAudit.checks_total} checks \u2014 ${formulaAudit.note}

| result | check | note |
|--------|-------|------|
${formulaRows}

The \`vdp\` row is a DOCUMENTED constant-family difference (code a=17.27/b=237.7
vs A&E 1996 a=17.625/b=243.04) \u2014 recorded as a known defect in
\`ESTIMATOR_AUDIT.vdp\` and deliberately not swapped; it is REPORTED here, not
failed.

## 6. Statuses and decisions (21 estimators)

Category mix (A\u2013E): ${categoryCounts}
Status mix: ${statusCounts}

| id | name | category | n eligible | gate | status | decision |
|----|------|----------|------------|------|--------|----------|
${statusRows}

Reward framework: no candidate reached acceptance gates \u2014
${"`REPLACE_WITH_VALIDATED_MODEL`"} is structurally unreachable in this run.
The composite layer (10 indexes) is summarized in
\`benchmark_results.json \u2192 decisions.composites\` with the same honesty rules.

## 7. Honest charts (counts only \u2014 no model-comparison chart exists, per \xA79)

Estimator category distribution:
${svgBarChart("Estimator categories (subjects)", Object.entries(results.categoryDistribution).map(([label, value]) => ({ label, value })), "#38bdf8")}

Validation-status distribution (per gates, policy-eligible evidence):
${svgBarChart("Validation statuses (subjects)", Object.entries(results.statusDistribution).map(([label, value]) => ({ label, value })), "#a78bfa")}

Selection-decision distribution:
${svgBarChart("Selection decisions (subjects)", Object.entries(results.decisionDistribution).map(([label, value]) => ({ label, value })), "#34d399")}

## 8. Required upgrade path

Real, co-located reference measurements with verifiable provenance \u2014 written
under a NEW protocol version \u2014 are required before any estimator can be
scored, selected, or labeled above ${"`UNVALIDATED`"}. Publication anchors
(${"`metadata.ts`"} rSquared values) remain project-defined illustrative
anchors: never local validation, never a measured score.

\u2014 end of report \u2014`;
  fs.writeFileSync(path.join(OUT_DIR, "VIRTUAL_SENSOR_ML_BENCHMARK.md"), md);
}
