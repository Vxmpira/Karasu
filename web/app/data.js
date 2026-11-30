/* Karasu prototype data.
   Live data points are real and name their source. Points with hot:false mark coverage planned for launch.
   Ties are [symbol, effect, why]. Effect: "+" helps the business, "-" hurts it, "~" depends on an open question, "0" noise. */
(function () {
  var ships = "Ship positions · sample from the reference post";
  var usda = "USDA Cattle on Feed · Nov 2025 report, used as a sample";
  var awards = "Federal award records · HigherGov";
  var dod = "Defense Department daily contract announcements";
  function soon(id, layer, name, ll, note) { return { id: id, layer: layer, name: name, lab: name.split(" · ")[0], ll: ll, hot: false, note: note || "" }; }

  var producer = "Producer. Its profit follows the crude price.";
  var crudeTanker = "Crude tanker owner. Ships held at sea tighten the fleet and lift day rates.";
  var refiner = "Refiner. Cheaper crude widens its margin, dearer crude squeezes it.";
  var oilTies = [["BZ", "~", "Brent is priced off Gulf supply."], ["CL", "~", "US crude moves with Brent."], ["XOM", "~", producer], ["CVX", "~", producer], ["SHEL", "~", producer], ["BP", "~", producer], ["COP", "~", producer],
    ["FRO", "~", crudeTanker], ["DHT", "~", crudeTanker], ["INSW", "~", crudeTanker], ["STNG", "~", "Product tanker owner. Runs LR2 ships like the one flagged."], ["VLO", "~", refiner], ["MPC", "~", refiner], ["DAL", "~", "Airline. Jet fuel is one of its largest costs."]];
  var importer = "Importer. Heavy imports mean it expects to sell, but stock that does not sell becomes markdowns.";
  var cattleTies = [["LE", "+", "Live cattle futures. Tight supply supports the price."], ["GF", "+", "Feeder cattle futures. Scarce calves cost more."],
    ["TSN", "-", "Packer. It pays more for cattle. Its beef unit lost $171M last quarter."], ["JBS", "-", "The world's largest meatpacker. Its US beef unit faces the same squeeze."],
    ["TXRH", "-", "Steakhouse chain. Beef is its largest food cost."], ["DRI", "-", "Owns LongHorn Steakhouse. Beef is a major cost."], ["MCD", "-", "One of the largest beef buyers in the world."], ["WEN", "-", "Burger chain. Beef is its core cost."],
    ["KR", "~", "Grocer. It passes beef prices on, but shoppers trade down."], ["PPC", "+", "Chicken producer. Shoppers switch to chicken when beef gets expensive."]];
  var pltr = [["PLTR", "+", "The awardee."]];

  var points = [
    /* ---------- energy */
    { id: "hormuz", layer: "energy", name: "Strait of Hormuz and Fujairah", lab: "Hormuz", ll: [56.5, 26.2], hot: true, when: "Nov 19th", detail: "tankers bunching",
      what: "The strait itself is thin. Tankers are bunching off Fujairah, on the Gulf of Oman side.", src: ships,
      tone: "open", readLabel: "Unresolved", weight: "High", horizon: "Days to weeks",
      read: "If those ships are loaded, oil is being held at sea. That is supply waiting to land, and it leans bearish for crude. If they are empty, they are queuing to load and exports are stalled, which leans bullish.",
      checks: ["Draft readings split loaded from empty. The one tanker profiled so far, AL BATEEN, is riding empty.", "Positioning: funds cut 23,740 Brent longs in the week to Nov 10th. A supply scare would show the opposite.", "Price: Brent fell from 114.29 on Oct 30th to 92.40. The market is not paying up for a shortage."],
      tied: oilTies,
      corr: [["albateen", "The flagged tanker parked here"], ["bab", "The next chokepoint on the route west"], ["cape", "The detour if this route shuts"], ["malacca", "Where most Gulf crude is headed"]] },
    { id: "albateen", layer: "energy", name: "Tanker AL BATEEN", lab: "AL BATEEN", ll: [56.42, 25.2], hot: true, when: "Nov 4th", detail: "silent since Nov 4th",
      what: "An LR2 tanker, 114,637 tonnes deadweight, sat off Fujairah from Aug 20th to Nov 4th, then stopped reporting its position. Draft 9.30 m of 15.37 m, so it is riding empty.", src: ships,
      tone: "open", readLabel: "Flagged", weight: "Medium", horizon: "Days",
      read: "Seventy-six days parked and then silence is unusual for a working tanker. One ship proves nothing about the market, but it is the kind of anomaly worth watching for company.",
      checks: ["Does it reappear, and where? A ship that resurfaces loaded far away tells a different story.", "Count how many other tankers in the anchorage show the same pattern.", "Its last stated destination was Khor Fakkan."],
      tied: [["STNG", "~", "Product tanker owner. Runs LR2 ships like this one."], ["FRO", "~", crudeTanker], ["BZ", "~", "Only if the pattern spreads to more ships."]],
      corr: [["hormuz", "The anchorage it sat in"]] },
    { id: "bab", layer: "energy", name: "Bab el-Mandeb and the Red Sea", lab: "Red Sea", ll: [43.3, 12.6], hot: true, when: "Nov 19th", detail: "still busy",
      what: "Tankers still run the full length of the Red Sea, from Suez to Bab el-Mandeb.", src: ships,
      tone: "flat", readLabel: "Neutral", weight: "Medium", horizon: "Weeks",
      read: "No sign of tankers rerouting around the Cape. With no detour, there is no extra voyage time or freight cost for the oil market to price.",
      checks: ["Watch tanker traffic at the Cape of Good Hope. A rise there while the Red Sea thins would flip this read.", "Containers tell a different story: the Port of Los Angeles credits disruption on the Suez route for part of its record volume. Tankers and box ships do not always move together."],
      tied: [["BZ", "0", "No detour, so no freight premium in the price."], ["FRO", "0", "Longer voyages would lift tanker rates. There are none yet."], ["STNG", "0", "Same: no detour, no rate lift."], ["ZIM", "0", "Container line on this route. Box ships are a separate story."]],
      corr: [["suez", "Same route, north end"], ["cape", "The alternative route"], ["la", "Container cargo diverted from this route"]] },
    soon("suez", "energy", "Suez Canal", [32.5, 30.0], "Transits by ship type, queue length, and the change on the week."),
    soon("bosphorus", "energy", "Bosphorus", [29.05, 41.05], "Black Sea crude and grain leaving through the strait."),
    soon("malacca", "energy", "Strait of Malacca", [101.0, 2.5], "Tanker and container flow into East Asia."),
    soon("cape", "energy", "Cape of Good Hope", [18.5, -34.4], "Ships taking the long way around Africa."),
    soon("danish", "energy", "Danish Straits", [11.0, 55.6], "Baltic crude leaving for world markets."),
    soon("rastanura", "energy", "Ras Tanura terminal", [50.16, 26.64], "Saudi export loadings."),
    soon("kharg", "energy", "Kharg Island terminal", [50.32, 29.24], "Iranian export loadings."),
    soon("raslaffan", "energy", "Ras Laffan gas terminal", [51.55, 25.92], "Qatari gas cargo loadings."),
    soon("novo", "energy", "Novorossiysk terminal", [37.8, 44.7], "Russian and Kazakh crude loadings."),
    soon("cushing", "energy", "Cushing oil hub", [-96.77, 35.98], "Weekly crude stocks at the WTI delivery point."),
    soon("houstonship", "energy", "Houston Ship Channel", [-95.0, 29.75], "Refinery row and export terminals."),
    soon("permian", "energy", "Permian Basin", [-102.1, 31.99], "Rig counts and output in the largest US oil field."),
    soon("bakken", "energy", "Bakken", [-103.0, 48.0], "North Dakota rig counts and output."),
    soon("marcellus", "energy", "Marcellus gas field", [-77.5, 41.5], "Appalachian gas output and pipeline flows."),
    soon("henryhub", "energy", "Henry Hub", [-92.1, 29.9], "The US natural gas pricing point."),
    soon("sabine", "energy", "Sabine Pass gas terminal", [-93.87, 29.73], "Gas export cargoes leaving the Gulf Coast."),
    soon("loop", "energy", "Louisiana Offshore Oil Port", [-90.03, 28.88], "The only US port that takes the largest tankers."),
    /* ---------- goods */
    { id: "la", layer: "goods", name: "Port of Los Angeles", lab: "Port of LA", ll: [-118.26, 33.73], hot: true, when: "Nov 12th", detail: "1.03M TEUs in Oct",
      what: "1,026,872 container units in October, the busiest October on record and the second-busiest month ever. Loaded imports rose 25% on the year. Loaded exports fell 7%.", src: "Port of Los Angeles · reported Nov 12th, 2026",
      tone: "bull", readLabel: "Bullish for US goods demand", weight: "High", horizon: "Weeks to a quarter",
      read: "Imports at a record pace mean retailers are still stocking shelves. That supports the railroads, truckers and ocean carriers that move the boxes. Union Pacific, the railroad out of the port, reported intermodal volume up 11% last quarter, which matches. Falling exports are the soft spot.",
      checks: ["November volume: the port says it is shaping up strong. A drop would end a five-month run.", "A dockworker strike threat was deferred, not removed. Labor talks are the event risk.", "The port credits disruption at Suez and Panama for part of the surge. If those routes clear, some volume leaves."],
      tied: [["UNP", "+", "Railroad out of the port. Its intermodal volume rose 11% last quarter."], ["BRK.B", "+", "Owns BNSF, the other railroad serving the port."], ["JBHT", "+", "Moves containers by truck and rail."], ["KNX", "+", "Truckload carrier hauling imports inland."], ["EXPD", "+", "Freight forwarder. Books the ocean space importers use."], ["ZIM", "+", "Ocean carrier on the Asia to US route."], ["MATX", "+", "Ocean carrier on the China to California route."],
        ["WMT", "~", importer], ["TGT", "~", importer], ["COST", "~", importer], ["HD", "~", importer], ["AMZN", "~", importer]],
      corr: [["unpq3", "The railroad's results confirm it"], ["panama", "Disruption here sends cargo to Los Angeles"], ["bab", "Suez route disruption does the same"], ["shanghai", "About 40% of this port's volume is China trade"]] },
    { id: "unpq3", layer: "goods", name: "Omaha, NE · Union Pacific results", lab: "Union Pacific", ll: [-95.93, 41.26], hot: true, when: "Oct 22nd", detail: "intermodal up 11%",
      what: "Union Pacific moved 956,000 containers and trailers in the third quarter, up 11%. Intermodal revenue rose 27% to $1.52B. Total carloads rose 6% to 2.29 million.", src: "Union Pacific results · reported Oct 22nd, 2026",
      tone: "bull", readLabel: "Confirms goods demand", weight: "Medium", horizon: "A quarter",
      read: "This is the inland half of the port story. Boxes that land in Los Angeles leave on these trains, and the railroad's count rose in step with the port's. Two independent sources agreeing is worth more than either alone.",
      checks: ["Weekly rail carloads: the next few weeks show whether the fourth quarter keeps pace.", "A proposed merger with Norfolk Southern is under federal review. A ruling changes the company more than any one quarter of volume."],
      tied: [["UNP", "+", "Its own results."], ["JBHT", "+", "Rides these trains with its containers."], ["BRK.B", "+", "Owns BNSF, the rival western railroad seeing the same cargo."]],
      corr: [["la", "Where the containers come ashore"]] },
    soon("panama", "goods", "Panama Canal", [-79.6, 9.1], "Daily transits, draft limits and the waiting line."),
    soon("shanghai", "goods", "Port of Shanghai", [121.6, 31.2], "The world's busiest container port."),
    soon("ningbo", "goods", "Port of Ningbo", [121.85, 29.9], "China's second export gateway."),
    soon("shenzhen", "goods", "Port of Shenzhen", [114.1, 22.5], "Electronics exports from the Pearl River Delta."),
    soon("singapore", "goods", "Port of Singapore", [103.8, 1.26], "Transshipment hub and bunker fuel market."),
    soon("busan", "goods", "Port of Busan", [129.04, 35.1], "Korea's export gateway."),
    soon("mumbai", "goods", "Nhava Sheva, Mumbai", [72.95, 18.95], "India's largest container port."),
    soon("colombo", "goods", "Port of Colombo", [79.85, 6.95], "Indian Ocean transshipment."),
    soon("jebelali", "goods", "Jebel Ali", [55.03, 25.0], "The Gulf's main container port."),
    soon("durban", "goods", "Port of Durban", [31.03, -29.87], "Southern Africa's main container port."),
    soon("rotterdam", "goods", "Port of Rotterdam", [4.3, 51.95], "Europe's largest port."),
    soon("hamburg", "goods", "Port of Hamburg", [9.95, 53.53], "Germany's export gateway."),
    soon("santos", "goods", "Port of Santos", [-46.3, -23.95], "Brazil's soy, sugar and beef exports."),
    soon("nynj", "goods", "Port of New York and New Jersey", [-74.15, 40.67], "The busiest East Coast gateway."),
    soon("savannah", "goods", "Port of Savannah", [-81.1, 32.08], "The Southeast's main container port."),
    soon("houstonport", "goods", "Port of Houston containers", [-95.27, 29.61], "The Gulf Coast's main container port."),
    soon("seatac", "goods", "Seattle and Tacoma", [-122.4, 47.3], "The Pacific Northwest gateway."),
    soon("chicago", "goods", "Chicago rail hub", [-87.65, 41.85], "Where the big railroads meet."),
    soon("memphis", "goods", "Memphis air hub", [-90.05, 35.12], "Overnight freight volume."),
    soon("laredo", "goods", "Laredo border crossing", [-99.5, 27.5], "The busiest US land port for trade with Mexico."),
    soon("detroit", "goods", "Detroit border crossing", [-83.07, 42.31], "Auto parts trade with Canada."),
    /* ---------- livestock */
    { id: "tsnq4", layer: "livestock", name: "Springdale, AR · Tyson results", lab: "Tyson results", ll: [-94.13, 36.19], hot: true, when: "Nov 16th", detail: "beef unit lost $171M",
      what: "Tyson's beef unit lost $171M, adjusted, in the quarter to Oct 3rd. Beef volume fell 6% on limited cattle supplies. The company expects sales to fall 3.5% to 5.5% in fiscal 2027.", src: "Tyson Foods results · reported Nov 16th, 2026",
      tone: "open", readLabel: "Confirms tight cattle", weight: "High", horizon: "Quarters",
      read: "This is the cattle shortage showing up in a company's accounts. Scarce cattle cost more than packers can pass on, so the squeeze lands on Tyson's beef margin. The year-old feedyard counts on this map pointed here, and the results agree.",
      checks: ["Tyson guides its beef unit to another loss in fiscal 2027. A smaller loss than guided would mean the squeeze is easing.", "Monthly feedyard placements: more cattle entering yards is the first sign of relief.", "Chicken and prepared foods carried the company. Watch whether they still do."],
      tied: [["TSN", "-", "Its own results. The beef unit lost $654M, adjusted, across fiscal 2026."], ["JBS", "-", "The world's largest meatpacker. Its US beef unit faces the same squeeze."], ["LE", "+", "Live cattle futures. Packers losing money on scarce cattle means prices are high."], ["GF", "+", "Feeder cattle futures. Same shortage, one step earlier."], ["PPC", "+", "Chicken producer. Shoppers switch to chicken when beef gets expensive."]],
      corr: [["ne", "The feedyards it buys from"], ["tysonne", "The plant it closed to cut losses"], ["border", "One cause of the shortage"]] },
    { id: "ne", layer: "livestock", name: "Nebraska feedyards", lab: "Nebraska", ll: [-99.9, 41.6], hot: true, when: "Nov 2025", detail: "2.64M head",
      what: "2.64 million cattle on feed on Nov 1st, 2025, the most of any state.", src: usda,
      tone: "bull", readLabel: "Bullish for cattle", weight: "High", horizon: "Months",
      read: "Nebraska overtook Texas as the largest feeding state while the national count fell 2% to 11.7 million. Supply is tightening everywhere, and what is left is concentrating here.",
      checks: ["Next monthly report: do placements keep falling? October placements were the lightest since 1996.", "Watch Nebraska packing plants. A closure there already cut 7 to 8% of capacity."],
      tied: cattleTies,
      corr: [["ks", "Same supply picture"], ["tx", "Same supply picture"], ["tysonne", "The plant closure nearby"], ["tsnq4", "The packer results that confirm it"]] },
    { id: "ks", layer: "livestock", name: "Kansas feedyards", lab: "Kansas", ll: [-100.6, 38.2], hot: true, when: "Nov 2025", detail: "2.46M head",
      what: "2.46 million cattle on feed on Nov 1st, 2025.", src: usda,
      tone: "bull", readLabel: "Bullish for cattle", weight: "Medium", horizon: "Months",
      read: "Part of the same national picture: 11.7 million head on feed, down 2% on the year, with the herd at a 74-year low. Tight supply supports cattle prices.",
      checks: ["State counts in the next monthly report.", "Compare placements here with Nebraska and Texas."],
      tied: cattleTies.slice(0, 4),
      corr: [["ne", "Same supply picture"], ["tx", "Same supply picture"]] },
    { id: "tx", layer: "livestock", name: "Texas feedyards", lab: "Texas Panhandle", ll: [-101.8, 35.2], hot: true, when: "Nov 2025", detail: "2.63M head",
      what: "2.63 million cattle on feed on Nov 1st, 2025, just behind Nebraska.", src: usda,
      tone: "bull", readLabel: "Bullish for cattle", weight: "Medium", horizon: "Months",
      read: "Texas feedyards are closest to the Mexican border, so the halt on Mexican cattle imports bites here first.",
      checks: ["News on the import halt: a reopening would refill Texas yards first.", "State counts in the next monthly report."],
      tied: cattleTies.slice(0, 4),
      corr: [["border", "The stalled supply line"], ["ne", "Same supply picture"], ["ks", "Same supply picture"]] },
    { id: "border", layer: "livestock", name: "Southern border cattle crossings", lab: "Border crossings", ll: [-106.6, 31.8], hot: true, when: "Late 2025", detail: "imports stalled",
      what: "Cattle imports from Mexico remain stalled by the New World screwworm outbreak.", src: "RFD-TV market reports · late 2025",
      tone: "bull", readLabel: "Bullish for feeder cattle", weight: "High", horizon: "Months",
      read: "Mexican feeder cattle normally top up US feedyards. With that line shut, yards compete for a smaller pool of animals, which lifts what they pay.",
      checks: ["A reopening date from the Agriculture Department would flip this fast.", "Watch feeder cattle futures against live cattle: the gap shows who is absorbing the squeeze."],
      tied: [["GF", "+", "Feeder cattle futures. Fewer calves, higher price."], ["LE", "+", "Live cattle futures. Follows feeder supply by months."], ["TSN", "-", "Packer. Fewer cattle to buy, at higher prices."], ["JBS", "-", "Packer. Same squeeze."]],
      corr: [["tx", "The yards that feel it first"], ["tsnq4", "Where the shortage shows in results"]] },
    { id: "tysonne", layer: "livestock", name: "Nebraska packing plant closure", lab: "Plant closure", ll: [-99.74, 40.78], hot: true, when: "Late 2025", detail: "7 to 8% of capacity",
      what: "A Tyson beef plant closure removed about 7 to 8% of packing capacity. Analysts say Nebraska's remaining plants can still handle demand.", src: "RFD-TV market reports · late 2025",
      tone: "open", readLabel: "Two-sided", weight: "Medium", horizon: "Quarters",
      read: "Fewer packing lines means fewer bidders for each animal, which can weigh on what feedyards are paid even while cattle are scarce. For Tyson it trims cost at a time when its beef unit is losing money.",
      checks: ["Tyson's beef result in its next quarter: guided to a loss again.", "Cash cattle prices in Nebraska against the futures."],
      tied: [["TSN", "~", "Closed the plant to cut losses. Lower cost, lower volume."], ["LE", "-", "Fewer packing lines means fewer bidders for cattle."]],
      corr: [["ne", "The feedyards that sold to it"], ["tsnq4", "The losses behind the closure"]] },
    soon("colorado", "livestock", "Colorado feedyards", [-104.0, 40.3], "State cattle on feed counts."),
    soon("iowa", "livestock", "Iowa hog barns", [-93.5, 42.0], "Quarterly hogs and pigs counts."),
    soon("nchogs", "livestock", "North Carolina hog barns", [-78.2, 35.0], "Quarterly hogs and pigs counts."),
    soon("georgia", "livestock", "Georgia poultry", [-83.4, 32.6], "Weekly broiler hatchery numbers."),
    soon("arkansas", "livestock", "Arkansas poultry", [-92.4, 35.0], "Weekly broiler hatchery numbers."),
    soon("wisconsin", "livestock", "Wisconsin dairy", [-89.6, 44.5], "Monthly milk production."),
    soon("cadairy", "livestock", "California dairy", [-119.6, 36.4], "Monthly milk production in the largest dairy state."),
    soon("brazil", "livestock", "Brazil cattle", [-56.0, -13.0], "The largest beef exporter."),
    soon("argentina", "livestock", "Argentina cattle", [-61.0, -35.0], "Pampas herd and export policy."),
    soon("australia", "livestock", "Australia cattle", [145.0, -23.0], "Herd size and export volumes."),
    soon("nz", "livestock", "New Zealand dairy", [175.5, -38.0], "Milk output and auction prices."),
    soon("chinahogs", "livestock", "China hog herd", [113.0, 28.0], "The largest pork market in the world."),
    /* ---------- contracts */
    { id: "palo", layer: "contracts", name: "Palo Alto, CA · PLTR", lab: "Palo Alto · PLTR", ll: [-122.14, 37.44], hot: true, when: "Mar 2026", detail: "$83.9M in two orders", amt: "$83.9M", usd: 83.915, co: "PLTR", payer: "US Army",
      what: "Two Army delivery orders list this place of performance: up to $45.2M in Feb 2026 and up to $38.7M in Mar 2026.", src: awards,
      tone: "bull", readLabel: "Supportive for PLTR", weight: "Low", horizon: "Quarters",
      read: "Orders are landing under the Army agreement signed on Jul 31st, 2025. They confirm the trend more than they move it.",
      checks: ["Confirm the obligated amount on each award record, not just the ceiling.", "Set orders booked each quarter against reported US government revenue: $953M in Q3 2026.", "A slowdown in new orders would show up here before it shows in results."],
      tied: pltr, corr: [["huachuca", "Same agreement"], ["huntsville", "Same agreement"], ["dc", "Same parent contract"]] },
    { id: "huachuca", layer: "contracts", name: "Fort Huachuca, AZ · PLTR", lab: "Fort Huachuca · PLTR", ll: [-110.35, 31.55], hot: true, when: "Mar 2026", detail: "$6.8M", amt: "$6.8M", usd: 6.764, co: "PLTR", payer: "US Army",
      what: "Army Intelligence Data Platform built into 13 military intelligence courses. Up to $6.8M over 3 years.", src: awards,
      tone: "bull", readLabel: "Supportive for PLTR", weight: "Low", horizon: "Years",
      read: "Too small to move revenue. It matters as lock-in: soldiers trained on the product become users who ask for it.",
      checks: ["Look for more orders from the same schoolhouse over the 3-year term.", "Watch for the same training model at other Army schools."],
      tied: pltr, corr: [["palo", "Same agreement"], ["huntsville", "Same agreement"]] },
    { id: "huntsville", layer: "contracts", name: "Huntsville, AL · PLTR", lab: "Huntsville · PLTR", ll: [-86.6, 34.73], hot: true, when: "Mar 2026", detail: "$4.5M", amt: "$4.5M", usd: 4.52, co: "PLTR", payer: "US Army",
      what: "Property accountability rollout across Army units, ordered by ACC Redstone.", src: awards,
      tone: "bull", readLabel: "Supportive for PLTR", weight: "Low", horizon: "Quarters",
      read: "A logistics use, away from the intelligence core. Breadth of use is what fills the agreement's $10B ceiling.",
      checks: ["Does the 9-month order get extended past Dec 8th, 2026?", "Look for the same rollout at more units."],
      tied: pltr, corr: [["palo", "Same agreement"], ["huachuca", "Same agreement"]] },
    { id: "dc", layer: "contracts", name: "Washington Navy Yard, DC · PLTR", lab: "Navy Yard · PLTR", ll: [-77.0, 38.87], hot: true, when: "2026", detail: "value not shown", amt: "Not shown", co: "PLTR", payer: "US Navy",
      what: "A Navy delivery order for Palantir licenses, placed under the same parent contract as the Army orders.", src: awards,
      tone: "bull", readLabel: "Supportive for PLTR", weight: "Unknown", horizon: "Quarters",
      read: "A second service buying through the same contract would widen the customer base beyond the Army.",
      checks: ["The record shows no dollar value. Confirm the amount before leaning on it.", "Look for more Navy order numbers under the same parent contract."],
      tied: pltr, corr: [["palo", "Same parent contract"]] },
    { id: "hii", layer: "contracts", name: "Newport News, VA · HII", lab: "Newport News · HII", ll: [-76.43, 36.98], hot: true, when: "Sep 2026", detail: "$5.10B", amt: "$5.10B", usd: 5099.973, co: "HII", payer: "US Navy",
      what: "A $5.10B Navy contract for the refueling and overhaul of the aircraft carrier USS Harry S. Truman, finalized at the end of September.", src: dod + " · Sep 2026",
      tone: "bull", readLabel: "Bullish for HII", weight: "High", horizon: "Years",
      read: "Years of shipyard work under one contract. It first shows up in fourth-quarter results. HII booked $32.4B of new awards in the third quarter and raised its shipbuilding revenue guide, so this is one piece of a much larger order wave.",
      checks: ["Fourth-quarter backlog, where this award first appears.", "Shipbuilding margin: the company kept its 6.0% to 6.5% guide, so more work is not yet lifting margin.", "It is an incentive contract, so cost overruns come out of the yard's profit."],
      tied: [["HII", "+", "The awardee."], ["BWXT", "+", "Makes the Navy's reactor fuel and parts. A carrier refueling uses both."], ["CW", "+", "Supplies pumps and valves for Navy nuclear ships."]],
      corr: [["groton", "The other big Navy shipbuilding award"]] },
    { id: "groton", layer: "contracts", name: "Groton, CT · GD and HII", lab: "Groton · GD", ll: [-72.08, 41.35], hot: true, when: "Jul 29th", detail: "$11.9B", amt: "$11.9B", usd: 11900, co: "GD", shared: true, payer: "US Navy",
      what: "The Navy awarded $11.9B to General Dynamics and HII for Columbia-class and Virginia-class submarines.", src: dod + " · Jul 29th, 2026",
      tone: "bull", readLabel: "Bullish for GD and HII", weight: "High", horizon: "Years",
      read: "Submarines are the Navy's top shipbuilding priority, and only these two yards build them. General Dynamics went on to book $93.8B of defense orders in the third quarter, led by submarines, so this award was the start of the wave.",
      checks: ["How the $11.9B splits between the two companies.", "Delivery schedules: both yards have run behind, and late boats cost margin.", "General Dynamics' Marine Systems margin: 7.9% last quarter."],
      tied: [["GD", "+", "Awardee. Builds both submarine classes at Groton."], ["HII", "+", "Awardee. Builds sections and whole boats at Newport News."], ["BWXT", "+", "Builds the reactors for both submarine classes."], ["CW", "+", "Supplies pumps and valves for Navy nuclear ships."]],
      corr: [["hii", "The other big Navy shipbuilding award"]] },
    { id: "tucson", layer: "contracts", name: "Tucson, AZ · RTX", lab: "Tucson · RTX", ll: [-110.93, 32.16], hot: true, when: "Sep 28th", detail: "$20.7B", amt: "$20.7B", usd: 20700, co: "RTX", payer: "US Air Force",
      what: "Raytheon won a $20.7B Air Force contract for AMRAAM air-to-air missiles.", src: dod + " · Sep 28th, 2026",
      tone: "bull", readLabel: "Bullish for RTX", weight: "High", horizon: "Years",
      read: "One of the largest missile awards on record. It locks in production for years and signals that stockpiles are being rebuilt. RTX's backlog reached $340B after the quarter.",
      checks: ["The contract is not definitized yet: the final price is still being negotiated.", "How much is obligated now against the $20.7B ceiling.", "Whether RTX lifts its missile output plans at its next results."],
      tied: [["RTX", "+", "The awardee, through its Raytheon unit."]], corr: [] },
    { id: "stratford", layer: "contracts", name: "Stratford, CT · LMT", lab: "Stratford · LMT", ll: [-73.13, 41.19], hot: true, when: "Sep 18th", detail: "$234.5M", amt: "$234.5M", usd: 234.461, co: "LMT", payer: "US Army",
      what: "Sikorsky, a Lockheed Martin company, received a $234.5M contract modification for UH-60M Black Hawk helicopters.", src: dod + " · Sep 18th, 2026",
      tone: "bull", readLabel: "Supportive for LMT", weight: "Low", horizon: "Quarters",
      read: "Steady production money on a long-running program. Small next to Lockheed's size, but it keeps the Black Hawk line funded.",
      checks: ["Look at the pattern of modifications through the year, not one alone.", "Army plans for the Black Hawk's replacement set how long this line runs."],
      tied: [["LMT", "+", "The awardee, through Sikorsky."], ["GE", "+", "Makes the Black Hawk's T700 engines."]], corr: [["orlando", "Same company"], ["cosprings", "Same company"]] },
    { id: "orlando", layer: "contracts", name: "Orlando, FL · LMT", lab: "Orlando · LMT", ll: [-81.38, 28.54], hot: true, when: "Jul 2026", detail: "$502.4M", amt: "$502.4M", usd: 502.382, co: "LMT", payer: "US Army",
      what: "A $502.4M Army contract for post-production support of the Apache helicopter's targeting and night-vision sensors.", src: dod + " · Jul 2026",
      tone: "bull", readLabel: "Supportive for LMT", weight: "Low", horizon: "Years",
      read: "Support contracts are steady, repeat revenue, but this one is small next to a company of Lockheed's size.",
      checks: ["Look for the production orders that tend to follow support work.", "Check the obligated amount at award."],
      tied: [["LMT", "+", "The awardee."], ["BA", "0", "Builds the Apache. Sensor support does not change its order book."]], corr: [["stratford", "Same company"], ["cosprings", "Same company"]] },
    { id: "cosprings", layer: "contracts", name: "Colorado Springs, CO · LMT", lab: "Colorado Springs · LMT", ll: [-104.72, 38.83], hot: true, when: "Jul 2026", detail: "$105M", amt: "$105M", usd: 105, co: "LMT", payer: "US Space Force",
      what: "A task order of up to $105M for Global Positioning System modifications.", src: dod + " · Jul 2026",
      tone: "bull", readLabel: "Supportive for LMT", weight: "Low", horizon: "Quarters",
      read: "Lockheed builds the GPS satellites, so upgrade work stays with it. Small, but it is the kind of contract a rival cannot take.",
      checks: ["Track task orders against the ceiling.", "Watch the next GPS satellite block award."],
      tied: [["LMT", "+", "The awardee."], ["LHX", "~", "Builds GPS navigation payloads. Upgrade work can pull in its hardware."]], corr: [["stratford", "Same company"], ["orlando", "Same company"], ["vvx", "Same city"]] },
    { id: "vvx", layer: "contracts", name: "Colorado Springs, CO · VVX", lab: "Colorado Springs · VVX", ll: [-104.82, 38.93], hot: true, when: "Sep 2026", detail: "$231.8M", amt: "$231.8M", usd: 231.758, co: "VVX", payer: "US Air Force",
      what: "V2X received a contract action with a ceiling of $231.8M for base support services.", src: dod + " · Sep 2026",
      tone: "bull", readLabel: "Bullish for VVX", weight: "Medium", horizon: "Quarters",
      read: "V2X is far smaller than the big primes, so an award of this size carries real weight. Its Air Force revenue rose 50% last quarter, and this adds to that line.",
      checks: ["The price is not final yet: watch for the definitized amount.", "Air Force revenue in the next results: $251.3M last quarter."],
      tied: [["VVX", "+", "The awardee."]], corr: [["cosprings", "Same city"]] },
    { id: "liverpool", layer: "contracts", name: "Liverpool, NY · LMT", lab: "Liverpool · LMT", ll: [-76.22, 43.11], hot: true, when: "2026", detail: "$17.5M", amt: "$17.5M", usd: 17.527, co: "LMT", payer: "US Air Force",
      what: "A $17.5M contract for sustainment of the AN/FPS-117 long-range radar.", src: dod + " · 2026",
      tone: "flat", readLabel: "Noise for LMT", weight: "Low", horizon: "Quarters",
      read: "Routine upkeep on an existing radar. Too small to matter for a company this size. It is on the map so you can see what noise looks like next to signal.",
      checks: ["Nothing to check. Awards this small do not move the stock."],
      tied: [["LMT", "0", "The awardee. Too small to register."]], corr: [] },
    { id: "jax", layer: "contracts", name: "Jacksonville, FL · BAE Systems", lab: "Jacksonville · BAE", ll: [-81.66, 30.33], hot: true, when: "Jul 2026", detail: "$49.3M", amt: "$49.3M", usd: 49.34, co: "BAESY", payer: "US Navy",
      what: "A $49.3M contract to maintain, modernize and repair the USS Wichita.", src: dod + " · Jul 2026",
      tone: "bull", readLabel: "Supportive for BAE", weight: "Low", horizon: "Quarters",
      read: "Ship repair is steady work for the yard. Small next to BAE's size, but repair awards cluster, so the count matters more than any one.",
      checks: ["Count repair awards to this yard across the year.", "BAE trades in London, with US receipts under BAESY."],
      tied: [["BAESY", "+", "The awardee."]], corr: [] },
    { id: "kbr", layer: "contracts", name: "Johnson Space Center, TX · KBR", lab: "Houston · KBR", ll: [-95.09, 29.56], hot: true, when: "Apr 20th", detail: "$88.8M", amt: "$88.8M", usd: 88.8, co: "KBR", payer: "NASA",
      what: "NASA awarded $88.8M in fiscal 2026 to SGT Inc., a KBR company, for astronaut health support. The contract is worth up to $3.6B.", src: "Bloomberg Government · Apr 20th, 2026",
      tone: "open", readLabel: "Two-sided for KBR", weight: "Medium", horizon: "Quarters",
      read: "Not military: this is NASA money, and it jumped ahead of the Artemis II launch. But KBR says NASA is taking work in-house, and revenue in the unit that holds this contract fell 5% last quarter. One strong award does not offset that.",
      checks: ["Mission Technology revenue in the next results: $1.3B last quarter, down 5%.", "KBR plans to spin this unit off as a separate company, targeted for Jan 4th, 2027. After that the contract belongs to the new company.", "Track obligations against the $3.6B ceiling."],
      tied: [["KBR", "~", "The awardee. The award helps, the NASA pullback hurts."]], corr: [] },
    soon("fortworth", "contracts", "Fort Worth, TX · aircraft awards", [-97.44, 32.77], "Fighter aircraft production and sustainment awards."),
    soon("stlouis", "contracts", "St. Louis, MO · aircraft awards", [-90.37, 38.75], "Fighter and trainer aircraft awards."),
    soon("sandiego", "contracts", "San Diego, CA · shipyard awards", [-117.15, 32.69], "Navy support ship construction and repair."),
    soon("pascagoula", "contracts", "Pascagoula, MS · shipyard awards", [-88.56, 30.35], "Destroyer and amphibious ship construction."),
    soon("bethesda", "contracts", "Bethesda, MD · health research awards", [-77.1, 39.0], "Federal medical research grants and contracts."),
    soon("atlanta", "contracts", "Atlanta, GA · health agency awards", [-84.33, 33.8], "Disease control and public health contracts."),
    soon("oakridge", "contracts", "Oak Ridge, TN · energy lab awards", [-84.27, 36.01], "Energy Department research and nuclear contracts."),
    soon("sacramento", "contracts", "Sacramento, CA · state awards", [-121.49, 38.58], "The largest state budget in the country."),
    soon("ottawa", "contracts", "Ottawa · Canada government awards", [-75.7, 45.42], "Federal procurement and defense purchases."),
    soon("london", "contracts", "London · UK government awards", [-0.12, 51.5], "Health service, defense and central government contracts."),
    soon("brussels", "contracts", "Brussels · NATO and EU awards", [4.35, 50.85], "Alliance and European Union tenders."),
    soon("paris", "contracts", "Paris · France government awards", [2.35, 48.86], "Defense, nuclear and rail procurement."),
    soon("berlin", "contracts", "Berlin · Germany government awards", [13.4, 52.52], "Defense fund and infrastructure spending."),
    soon("newdelhi", "contracts", "New Delhi · India government awards", [77.21, 28.61], "Defense and infrastructure tenders."),
    soon("seoul", "contracts", "Seoul · Korea government awards", [126.98, 37.57], "Defense exports and shipbuilding orders."),
    soon("tokyo", "contracts", "Tokyo · Japan government awards", [139.75, 35.68], "Defense and infrastructure spending."),
    soon("canberra", "contracts", "Canberra · Australia government awards", [149.13, -35.28], "Submarine and defense purchases.")
  ];

  var tickers = {
    PLTR: { n: "Palantir Technologies", s: "Software", g: "contracts" }, HII: { n: "Huntington Ingalls Industries", s: "Shipbuilding", g: "contracts" }, GD: { n: "General Dynamics", s: "Defense", g: "contracts" },
    RTX: { n: "RTX", s: "Defense and aerospace", g: "contracts" }, LMT: { n: "Lockheed Martin", s: "Defense", g: "contracts" }, VVX: { n: "V2X", s: "Defense services", g: "contracts" }, BAESY: { n: "BAE Systems", s: "Defense", g: "contracts" },
    KBR: { n: "KBR", s: "Engineering and government services", g: "contracts" }, BWXT: { n: "BWX Technologies", s: "Naval nuclear", g: "contracts" }, CW: { n: "Curtiss-Wright", s: "Defense components", g: "contracts" },
    GE: { n: "GE Aerospace", s: "Aircraft engines", g: "contracts" }, BA: { n: "Boeing", s: "Aerospace", g: "contracts" }, LHX: { n: "L3Harris Technologies", s: "Defense electronics", g: "contracts" },
    TSN: { n: "Tyson Foods", s: "Meat packing", g: "livestock" }, JBS: { n: "JBS", s: "Meat packing", g: "livestock" }, PPC: { n: "Pilgrim's Pride", s: "Poultry", g: "livestock" }, TXRH: { n: "Texas Roadhouse", s: "Restaurants", g: "livestock" },
    DRI: { n: "Darden Restaurants", s: "Restaurants", g: "livestock" }, MCD: { n: "McDonald's", s: "Restaurants", g: "livestock" }, WEN: { n: "Wendy's", s: "Restaurants", g: "livestock" }, KR: { n: "Kroger", s: "Grocery", g: "livestock" },
    UNP: { n: "Union Pacific", s: "Railroad", g: "goods" }, "BRK.B": { n: "Berkshire Hathaway", s: "Owns BNSF Railway", g: "goods" }, JBHT: { n: "J.B. Hunt", s: "Trucking and intermodal", g: "goods" }, KNX: { n: "Knight-Swift", s: "Trucking", g: "goods" },
    EXPD: { n: "Expeditors International", s: "Freight forwarding", g: "goods" }, ZIM: { n: "ZIM Integrated Shipping", s: "Container shipping", g: "goods" }, MATX: { n: "Matson", s: "Container shipping", g: "goods" },
    WMT: { n: "Walmart", s: "Retail", g: "goods" }, TGT: { n: "Target", s: "Retail", g: "goods" }, COST: { n: "Costco", s: "Retail", g: "goods" }, HD: { n: "Home Depot", s: "Retail", g: "goods" }, AMZN: { n: "Amazon", s: "Retail", g: "goods" },
    XOM: { n: "Exxon Mobil", s: "Oil and gas", g: "energy" }, CVX: { n: "Chevron", s: "Oil and gas", g: "energy" }, SHEL: { n: "Shell", s: "Oil and gas", g: "energy" }, BP: { n: "BP", s: "Oil and gas", g: "energy" }, COP: { n: "ConocoPhillips", s: "Oil and gas", g: "energy" },
    FRO: { n: "Frontline", s: "Crude tankers", g: "energy" }, DHT: { n: "DHT Holdings", s: "Crude tankers", g: "energy" }, INSW: { n: "International Seaways", s: "Tankers", g: "energy" }, STNG: { n: "Scorpio Tankers", s: "Product tankers", g: "energy" },
    VLO: { n: "Valero Energy", s: "Refining", g: "energy" }, MPC: { n: "Marathon Petroleum", s: "Refining", g: "energy" }, DAL: { n: "Delta Air Lines", s: "Airline", g: "energy" },
    BZ: { n: "Brent crude", s: "Futures", g: "futures" }, CL: { n: "WTI crude", s: "Futures", g: "futures" }, LE: { n: "Live cattle", s: "Futures", g: "futures" }, GF: { n: "Feeder cattle", s: "Futures", g: "futures" }
  };
  function fin(sym, asof, rev, revLabel, kpis, note) { tickers[sym].asof = asof; tickers[sym].rev = rev; tickers[sym].revLabel = revLabel; tickers[sym].kpis = kpis; if (note) tickers[sym].note = note; }
  fin("PLTR", "Q3 2026 · reported Nov 2nd, 2026", 2313, "$2.31B", [["Revenue", "$2.313B", "Up 96% on the year. The first quarter above $2B."], ["US government", "$953M", "Up 96% on the year and 18% on the quarter."], ["US commercial", "$984M", "Up 148%. It passed US government for the first time."], ["Next quarter guide", "$2.65B", "The company's own forecast: $2.649B to $2.653B."]],
    "Palantir sells software, so it leaves no cargo to track. What it leaves is contract awards, and every one is a public record with a date, an amount and a place. The Army agreement behind these orders has a ceiling of $10B over 10 years, signed Jul 31st, 2025.");
  tickers.PLTR.mix = [["US commercial", 984, "#FF2D95"], ["US government", 953, "#ECEAF4"], ["Rest of world", 376, "#6F6B80"]];
  tickers.PLTR.base = 953; tickers.PLTR.baseLabel = "US government revenue ($953M)";
  tickers.PLTR.read = { label: "Supportive, low weight", tone: "bull", weight: "Low", horizon: "Quarters", parts: [
    ["What the trail says", "Orders keep landing under the Army agreement, and across more uses each time: analytics, training, logistics. The contract is being used, not just held."],
    ["Size check", "The four priced orders total $95.2M. That is about 10% of one quarter of US government revenue ($953M). No single order is above 5%."],
    ["What matters more now", "US commercial revenue passed US government for the first time last quarter. Award flow explains less of this stock than it used to, so weigh it against commercial deal growth."]] };
  tickers.PLTR.steps = ["Pull each award by its order number and confirm the obligated amount, not only the ceiling.", "Add up new obligations each quarter and set them against reported US government revenue: $953M in Q3 2026.", "Watch the next report. The company guides Q4 revenue to $2.649B to $2.653B. Strong award flow with a miss would mean the awards were already in the price.", "What would flip the read: a full quarter with no new orders, or a protest or cancellation on the Army agreement."];
  fin("HII", "Q3 2026 · reported Oct 29th, 2026", 3537, "$3.54B", [["Revenue", "$3.54B", "Up 10.8% on the year. A record third quarter."], ["New awards in the quarter", "$32.4B", "Roughly nine quarters of revenue booked in one."], ["Operating margin", "7.0%", "Up from 5.0% a year earlier."], ["Shipbuilding revenue guide", "$10.5B to $10.7B", "Raised with these results."]],
    "The $5.10B carrier overhaul was finalized at the end of September and first shows up in fourth-quarter results.");
  fin("GD", "Q3 2026 · reported Oct 30th, 2026", 14566, "$14.57B", [["Revenue", "$14.57B", "Up 12.9% on the year, with growth in all four segments."], ["Orders in the quarter", "$98.8B", "Led by Virginia-class and Columbia-class submarine orders."], ["Backlog", "$220.3B", "About 15 quarters of revenue."], ["Marine Systems revenue", "$4.96B", "Up 21.1%. This is the submarine business."]]);
  fin("RTX", "Q3 2026 · reported Oct 20th, 2026", 24965, "$24.97B", [["Sales", "$24.97B", "Up 11% on the year."], ["Backlog", "$340B", "A record: $176B commercial and $164B defense."], ["New awards in the quarter", "Over $81B", "Includes multi-year Tomahawk and AMRAAM contracts."], ["2026 sales outlook", "$97.0B to $97.5B", "Raised with these results."]],
    "The AMRAAM contract was awarded undefinitized, which means work can start while the final price is still being negotiated.");
  fin("LMT", "Q3 2026 · reported Oct 22nd, 2026", 20711, "$20.71B", [["Sales", "$20.71B", "Up 11% on the year."], ["Backlog", "$292.0B", "A record, up 27% in one quarter."], ["Net earnings", "$1.8B", "$7.97 a share, up 14%."], ["2026 sales outlook", "$80B to $82B", "Raised for the second quarter running."]]);
  fin("VVX", "Q3 2026 · reported Nov 2nd, 2026", 1271, "$1.27B", [["Revenue", "$1.27B", "Up 9% on the year."], ["Air Force revenue", "$251.3M", "Up 50% as new programs ramp."], ["Backlog", "$12.8B", "About 10 quarters of revenue."], ["2026 revenue guide", "$4.95B to $5.10B", "Raised with these results."]]);
  fin("KBR", "Q3 fiscal 2026 · reported Oct 29th, 2026", 2030, "$2.03B", [["Revenue", "$2.03B", "Up 5% on the year."], ["Mission Technology revenue", "$1.3B", "Down 5%. NASA is taking work in-house."], ["Sustainable Technology revenue", "$762M", "Up 26%. This side is carrying the growth."], ["Backlog and options", "$23.1B", "About 11 quarters of revenue."]],
    "KBR plans to spin off Mission Technology, the unit that holds its NASA work, as a separate company. The target date is Jan 4th, 2027.");
  fin("TSN", "Quarter to Oct 3rd, 2026 · reported Nov 16th, 2026", 14585, "$14.59B", [["Sales", "$14.59B", "Up 5.2% on the year."], ["Beef unit, quarter", "Lost $171M", "Adjusted. Volume fell 6% on limited cattle supplies."], ["Beef unit, fiscal 2026", "Lost $654M", "Adjusted. It lost $275M the year before."], ["Fiscal 2027 sales outlook", "Down 3.5% to 5.5%", "On lower beef volume and tight cattle supplies."]],
    "Tyson is where the cattle shortage turns into a number on an income statement. Cattle cost more than the company can pass on in beef prices.");
  fin("UNP", "Q3 2026 · reported Oct 22nd, 2026", 7197, "$7.20B", [["Operating revenue", "$7.20B", "Up 15% on the year. A record."], ["Intermodal volume", "956,000", "Containers and trailers, up 11%."], ["Intermodal revenue", "$1.52B", "Up 27%."], ["Total carloads", "2.29M", "Up 6%."]],
    "A proposed merger with Norfolk Southern is under federal review.");

  fin("BZ", "Reference post · week to Nov 10th", null, null, [["Jan 2027 contract", "92.40", "Up 0.45 on the day."], ["One-year range", "59.32 to 114.29", "Low on Jan 8th, high on Oct 30th."], ["One-year average", "82.81", "The price sits above it."], ["Fund longs", "266,349", "Down 23,740 on the week, near a one-year low."]]);
  fin("LE", "USDA Cattle on Feed · Dec 2025 report, used as a sample", null, null, [["On feed, Dec 1st, 2025", "11.73M head", "98% of a year earlier."], ["Placed in November", "1.60M", "89% of a year earlier."], ["Marketed in November", "1.52M", "88% of a year earlier."], ["The herd", "74-year low", "Fewer cattle exist to place on feed."]]);

  var feed = [
    ["Nov 19th", "energy", "Tankers bunch off Fujairah while the Strait of Hormuz runs thin", "open", "Unresolved", "hormuz"],
    ["Nov 16th", "livestock", "Tyson's beef unit loses $171M in the quarter as cattle stay scarce", "open", "Confirms tight cattle", "tsnq4"],
    ["Nov 12th", "goods", "Port of Los Angeles posts its busiest October on record: 1,026,872 container units", "bull", "Bullish", "la"],
    ["Nov 10th", "energy", "Funds cut 23,740 Brent long contracts in a week, to 266,349", "bear", "Bearish", "hormuz"],
    ["Nov 4th", "energy", "Tanker AL BATEEN stops reporting after 76 days parked off Fujairah", "open", "Flagged", "albateen"],
    ["Oct 22nd", "goods", "Union Pacific intermodal volume rises 11% in the third quarter", "bull", "Confirms", "unpq3"],
    ["Sep 28th", "contracts", "Raytheon wins a $20.7B Air Force missile contract", "bull", "Bullish", "tucson"],
    ["Sep 2026", "contracts", "Huntington Ingalls is awarded a $5.10B Navy carrier overhaul", "bull", "Bullish", "hii"],
    ["Sep 18th", "contracts", "Sikorsky receives $234.5M for Black Hawk helicopters", "bull", "Supportive", "stratford"],
    ["Jul 29th", "contracts", "Navy awards $11.9B for submarines to General Dynamics and HII", "bull", "Bullish", "groton"],
    ["Apr 20th", "contracts", "NASA health-support spending with a KBR unit jumps to $88.8M", "open", "Two-sided", "kbr"],
    ["Late 2025", "livestock", "Mexican cattle imports stay shut over the screwworm outbreak", "bull", "Bullish", "border"]
  ];

  /* illustrative shipping lanes, [lon, lat] */
  var lanes = [
    [[50.5, 27.5], [54, 26], [56.6, 26.5], [58.5, 24.5], [62, 21], [68, 14], [76, 7.2], [80.5, 5.3], [90, 5.8], [95.5, 5.9], [98.5, 4.2], [101, 2.4], [103.8, 1.2], [106.5, 4], [110, 9], [114, 15], [118.5, 21.5], [122.5, 26], [126, 30.5], [129.5, 33.5], [135, 33.3], [139.8, 34.6]],
    [[58.5, 24.5], [59.5, 20.5], [55, 15.5], [50, 13], [45.2, 12.2], [43.3, 12.6], [41.5, 15.5], [38.6, 20], [36, 24.5], [33.8, 27.8], [32.55, 29.9], [32.4, 31.6], [28, 33.5], [20, 35], [12.5, 37.3], [5, 37.8], [-2, 36.2], [-5.6, 35.95], [-9.8, 37], [-10.2, 43.5], [-6.5, 47.5], [-2, 49.8], [1.5, 51], [3.5, 52]],
    [[59.5, 20.5], [60, 15], [56, 5], [50, -5], [43.5, -13], [41, -18], [37.5, -24], [33.5, -29], [27, -34.5], [20, -35.8], [17, -34.5], [12, -28], [5, -15], [-5, -2], [-15, 8], [-22, 18], [-30, 28], [-18, 36], [-11, 42]],
    [[-30, 28], [-45, 27], [-65, 25], [-76, 26.5], [-79.8, 24.3], [-84, 24.5], [-90, 27], [-94.5, 28.8]],
    [[37.8, 44.6], [33, 43.3], [29.6, 41.6], [29.05, 41.05], [27.5, 40.6], [26.2, 40.1], [25, 38.5], [23.5, 36], [20, 35]],
    [[-94.5, 28.8], [-89, 25], [-86, 21.5], [-82, 15], [-80, 10], [-79.6, 9.1], [-80, 6], [-90, 4], [-110, 10], [-140, 20], [-170, 26], [-179.9, 27]],
    [[179.9, 27], [170, 30], [150, 33], [141, 34.5]],
    [[-79.8, 24.3], [-70, 32], [-50, 42], [-25, 48], [-8, 49.5], [-2, 49.8]],
    [[121.8, 31], [126, 31.5], [135, 33], [150, 38], [170, 44], [179.9, 46]],
    [[-179.9, 46], [-160, 46], [-140, 42], [-125, 36], [-118.5, 33.6]]
  ];

  var desks = {
    energy: { title: "Energy", color: "#FF2D95", readAt: "Nov 24th, 2026",
      kpis: [["Brent, Jan 2027 contract", "92.40", "Up 0.45 on the day. Down 21.89 from the Oct 30th high."], ["Managed money longs", "266,349", "Down 23,740 on the week. Close to a one-year low."], ["Managed money shorts", "135,118", "Up 16,632 on the week. A little above the one-year average."], ["Flagged tankers", "1", "AL BATEEN: parked 76 days, then went silent."]],
      brent: [64, 63, 61.5, 60.4, 59.32, 62, 66, 72, 80, 88, 82, 80, 89, 90, 86, 85, 78, 72, 74, 80, 77, 80, 83, 88, 100, 108, 114.29, 100, 94, 92.4],
      range: { low: 59.32, lowAt: "Jan 8th", high: 114.29, highAt: "Oct 30th", avg: 82.81, last: 92.40 },
      positioning: { week: "Week to Nov 10th", longs: 266349, longsChg: -23740, shorts: 135118, shortsChg: 16632, groups: [["Producers", -460693, -69930], ["Swap dealers", 276460, -10413], ["Managed money", 131231, -40372], ["Other reportables", 33611, 59674]] },
      tanker: [["Ship", "AL BATEEN"], ["Type", "LR2 tanker"], ["Size", "114,637 tonnes deadweight"], ["Draft", "9.30 m of 15.37 m, riding empty"], ["Parked", "Aug 20th to Nov 4th, 76 days off Fujairah"], ["Last signal", "Nov 4th, 21:31 UTC"], ["Stated destination", "Khor Fakkan"]],
      choke: [["Strait of Malacca", "About 24M", "At launch", "malacca"], ["Strait of Hormuz", "About 21M", "Thin, tankers bunching outside", "hormuz"], ["Suez Canal and pipeline", "About 9M", "At launch", "suez"], ["Bab el-Mandeb", "About 9M", "Still busy", "bab"], ["Cape of Good Hope", "About 6M", "At launch", "cape"], ["Danish Straits", "About 5M", "At launch", "danish"], ["Bosphorus", "About 3M", "At launch", "bosphorus"], ["Panama Canal", "About 2M", "At launch", "panama"]],
      drivers: [["Price", "Brent gave back the October spike: 114.29 on Oct 30th, 92.40 now, sitting just above its 101-day average."], ["Positioning", "Funds are leaving. Longs are near a one-year low while shorts are only average, so the selling came from longs closing, not new bets against oil."], ["On the water", "The strait is thin while tankers bunch off Fujairah. One LR2, AL BATEEN, sat 76 days empty and then went silent."], ["What is missing", "Loaded or empty is the whole question, and draft data answers it. That feed is the first one to connect."]],
      read: { label: "Bearish drift, not a rout", tone: "bear", weight: "High", horizon: "Weeks", text: "The market has priced out the supply scare. For the fall to become a rout, shorts would have to pile in, and they have not. For it to reverse, the ships off Fujairah would have to turn out to be stranded supply." },
      checks: ["Shorts: a jump well above 135,118 would mean new sellers arriving.", "The Fujairah anchorage: is the count rising or clearing?", "Brent holding its 101-day average near 90.88."],
      tied: [["Futures", ["BZ", "CL"]], ["Producers", ["XOM", "CVX", "SHEL", "BP", "COP"]], ["Tanker owners", ["FRO", "DHT", "INSW", "STNG"]], ["Refiners", ["VLO", "MPC"]], ["Fuel buyers", ["DAL"]]] },
    goods: { title: "Goods", color: "#49D7FF", readAt: "Nov 24th, 2026",
      kpis: [["Port of Los Angeles, October", "1,026,872", "Container units. The busiest October on record."], ["Loaded imports", "538,620", "Up 25% on the year, and 30% above the five-year October average."], ["Loaded exports", "114,981", "Down 7% on the year. The soft spot."], ["Rail intermodal, Q3", "Up 11%", "Union Pacific moved 956,000 containers and trailers."]],
      bars: { title: "Port of Los Angeles, monthly container units, 2026", rows: [["June", 1002734], ["July", 960464], ["August", 955907], ["September", 1042652], ["October", 1026872]], note: "Nearly 5 million units in five months, the strongest such run in the port's history. Year to date: 9,108,497, which is 5% ahead of last year." },
      split: [["Loaded imports", 538620, "#49D7FF"], ["Loaded exports", 114981, "#ECEAF4"], ["Empties and other", 373271, "#6F6B80"]],
      chain: [["Ocean carrier", "Brings the box across the Pacific", ["ZIM", "MATX"]], ["Port", "1,026,872 units in October", []], ["Forwarder", "Books and clears the cargo", ["EXPD"]], ["Rail and truck", "Intermodal volume up 11%", ["UNP", "BRK.B", "JBHT", "KNX"]], ["Retailer", "Stocks the shelf", ["WMT", "TGT", "COST", "HD", "AMZN"]]],
      drivers: [["Shoppers and restocking", "Consumer spending is holding and retailers are refilling inventories."], ["Trade policy shifts", "Importers move cargo when they see a window."], ["Trouble on other routes", "Disruption at Suez and Panama is steering cargo to Los Angeles."], ["The risk", "A dockworker strike threat was deferred, not removed, and rail delays are building."]],
      read: { label: "Bullish for US goods demand", tone: "bull", weight: "High", horizon: "Weeks to a quarter", text: "Imports at a record pace mean retailers are still stocking shelves, and the railroad's own count agrees. That supports the carriers that move the boxes. Exports falling 7% says US producers are selling less abroad." },
      checks: ["November volume: the port says it is shaping up strong. A drop would end the run.", "Labor talks: a strike would stop the flow outright.", "If Suez and Panama clear, some of this volume goes back to other ports."],
      tied: [["Rail", ["UNP", "BRK.B"]], ["Trucking", ["JBHT", "KNX"]], ["Forwarding", ["EXPD"]], ["Ocean", ["ZIM", "MATX"]], ["Retail", ["WMT", "TGT", "COST", "HD", "AMZN"]]] },
    livestock: { title: "Livestock", color: "#E8C77F", readAt: "Nov 29th, 2026",
      kpis: [["On feed, Dec 1st, 2025", "11.73M head", "98% of a year earlier."], ["Placed in November", "1.60M", "89% of a year earlier. Fewer cattle are going in."], ["Marketed in November", "1.52M", "88% of a year earlier, the second-lowest November since 1996."], ["Tyson beef unit, latest quarter", "Lost $171M", "Reported Nov 16th, 2026. Volume down 6%."]],
      bars: { title: "Cattle on feed by state, Nov 1st, 2025", rows: [["Nebraska", 2640000], ["Texas", 2630000], ["Kansas", 2460000]], note: "These three states hold about two thirds of the national total of 11.7 million. Nebraska passed Texas for the lead." },
      chain: [["The herd", "At a 74-year low", []], ["Feeder supply", "Mexican imports stalled", ["GF"]], ["Feedyards", "11.73M head, 98% of last year", ["LE"]], ["Packers", "Tyson beef unit lost $171M", ["TSN", "JBS"]], ["Menus and shelves", "Beef costs more, chicken gains", ["TXRH", "DRI", "MCD", "WEN", "KR", "PPC"]]],
      calendar: [["Cattle on Feed", "Monthly", "Head on feed, placements and marketings by state"], ["Cattle inventory", "January and July", "The size of the national herd"], ["Hogs and Pigs", "Quarterly", "Breeding herd and market hogs"], ["Livestock Slaughter", "Monthly", "Head processed and average weights"], ["Broiler Hatchery", "Weekly", "Eggs set and chicks placed"], ["Milk Production", "Monthly", "Output by state"]],
      drivers: [["The herd is at a 74-year low", "There are fewer cattle in the country to place on feed."], ["Mexican imports are stalled", "A screwworm outbreak has halted cattle coming north, which hits Texas yards first."], ["Packing capacity was cut", "A Tyson plant closure removed about 7 to 8% of capacity, so packers bid for fewer animals."], ["The squeeze is in the accounts", "Tyson's beef unit lost $654M across fiscal 2026 and is guided to lose money again."]],
      read: { label: "Bullish for cattle", tone: "bull", weight: "High", horizon: "Months", text: "Fewer cattle entering feedyards now means less beef in the months ahead. Tight supply supports cattle prices and squeezes the companies that buy cattle: packers first, then restaurants and grocers. Tyson's latest results show that squeeze is already here." },
      checks: ["Next monthly report: do placements keep falling?", "A reopening of Mexican imports would add supply and weaken the read.", "Tyson's next beef result against its own guide shows whether the squeeze is easing."],
      tied: [["Futures", ["LE", "GF"]], ["Packers", ["TSN", "JBS"]], ["Poultry", ["PPC"]], ["Restaurants", ["TXRH", "DRI", "MCD", "WEN"]], ["Grocery", ["KR"]]] },
    contracts: { title: "Contracts", color: "#35E08F", readAt: "Nov 24th, 2026",
      kpis: [["Awards on the map", "14", "Across eight companies, military and civilian."], ["Largest", "$20.7B", "RTX, for Air Force missiles."], ["Shipbuilding", "$17.0B", "Two Navy awards to GD and HII."], ["Order books, five companies", "$888B", "Record backlogs at RTX and LMT."]],
      books: [["RTX", 340, "$164B of it defense"], ["LMT", 292, "Up 27% in one quarter"], ["GD", 220.3, "After $98.8B of orders in the quarter"], ["KBR", 23.1, "Backlog and options"], ["VVX", 12.8, "About 10 quarters of revenue"]],
      drivers: [["Size against the company", "$5.1B is more than a full quarter of revenue for a shipbuilder. $45M is under 5% of a quarter for Palantir."], ["Obligated against ceiling", "The ceiling is the most that can be spent. Obligated dollars are what has been committed."], ["New against renewal", "A new customer or a new use says more than an option year on old work."], ["Signal against noise", "A $17.5M radar upkeep order is on the map on purpose, to show what noise looks like."]],
      read: { label: "Weigh each award", tone: "flat", weight: "Varies", horizon: "Quarters to years", text: "The biggest awards this year went to missiles and submarines, and the order books of the large primes are at records. That says where the defense budget is headed. Software and services awards are smaller in dollars but recur faster." },
      checks: ["Size every award against the company's quarterly revenue. The table does it for you.", "Check the obligated amount, not the ceiling.", "Health, energy, infrastructure, state and foreign awards join at launch."],
      tied: [["Missiles", ["RTX"]], ["Ships", ["HII", "GD", "BWXT", "CW"]], ["Aircraft and space", ["LMT", "GE", "BA", "LHX"]], ["Software", ["PLTR"]], ["Services", ["VVX", "KBR", "BAESY"]]] }
  };

  var sources = [
    ["Ship positions", "Energy, Goods", "Where every tanker and container ship is, which are parked, which went silent", "Free feed", "Seconds", "next"],
    ["Trader positioning", "Energy, Livestock", "Who is long and short each futures contract, by trader type", "Free", "Weekly", "sample"],
    ["Port volumes", "Goods", "Container counts at every major port", "Free", "Monthly", "sample"],
    ["Ocean shipment records", "Goods", "Which company imported what, from which supplier, by ship", "Public record", "Daily", "next"],
    ["Country trade totals", "Goods", "Imports and exports by product and country", "Free", "Monthly", "next"],
    ["Federal contract awards", "Contracts", "Every award from every agency, by company and place", "Free", "Daily", "sample"],
    ["Company results and filings", "Tickers", "Earnings, big contracts, insider trades and fund holdings", "Free", "As filed", "sample"],
    ["Cattle, hogs, poultry and dairy", "Livestock", "Herd counts, placements and slaughter by state", "Free", "Weekly to monthly", "sample"],
    ["Oil and gas inventories", "Energy", "Crude, gasoline and gas in storage, refinery runs, output by basin", "Free", "Weekly", "next"],
    ["Country economies", "Macro", "Growth, inflation, rates, jobs and debt for every country", "Free", "Monthly", "next"],
    ["Rail and truck freight", "Goods", "Weekly rail carloads and trucking rates", "Free", "Weekly", "next"],
    ["Crop progress and yields", "Crops", "Planting, condition and harvest for corn, soy, wheat and cotton", "Free", "Weekly", "later"],
    ["Power grid load and outages", "Energy", "Demand and generation by region, plant outages", "Free", "Hourly", "later"],
    ["Weather and storms", "All layers", "Hurricanes, freezes, droughts and floods over crops, ports and plants", "Free", "Hourly", "later"],
    ["Wildfires and earthquakes", "All layers", "Satellite fire detections and quakes near mines, plants and ports", "Free", "Minutes", "later"],
    ["Mines and metals output", "Metals", "Production by mine and country for copper, lithium, gold and more", "Free", "Monthly to yearly", "later"],
    ["Flight tracking", "Goods", "Cargo flights and airport volumes", "Free feed", "Seconds", "later"],
    ["Central bank decisions", "Macro", "Rate moves and balance sheets", "Free", "As announced", "later"],
    ["World news events, pinned to places", "All layers", "Strikes, protests, conflicts and policy moves, each tied to a location", "Free", "Minutes", "later"],
    ["Sanctions and export controls", "All layers", "Who and what is restricted, and which companies it touches", "Free", "As announced", "later"],
    ["Drug and device approvals", "Health", "Approvals, recalls and trial results by company", "Free", "As announced", "later"],
    ["Patents and trademarks", "Tickers", "What each company is filing to protect", "Free", "Weekly", "later"],
    ["Job postings and layoff notices", "Tickers", "Hiring and layoffs by company and state", "Free", "Daily", "later"],
    ["State and foreign government awards", "Contracts", "Procurement outside the US federal system", "Free", "Daily", "later"],
    ["Real-time exchange prices", "All layers", "Live quotes for stocks and futures", "Paid license", "Live", "later"]
  ];

  window.KARASU = { points: points, tickers: tickers, feed: feed, lanes: lanes, desks: desks, sources: sources,
    layers: { energy: ["Energy", "#FF2D95"], goods: ["Goods", "#49D7FF"], livestock: ["Livestock", "#E8C77F"], contracts: ["Contracts", "#35E08F"] },
    tones: { bull: "#35E08F", bear: "#FF7A90", open: "#E8C77F", flat: "#A3A0B4" },
    presets: [["World", null], ["United States", [[-125.5, 24], [-66.5, 49.8]]], ["Persian Gulf", [[41, 10], [66, 33]]], ["Europe", [[-12, 35], [42, 60]]], ["East Asia", [[95, -4], [146, 42]]]] };
})();

/* ---------- Additions, Nov 29th, 2026: 21 more live data points, 13 more tickers, fresher livestock figures.
   Every figure below was read from the named source. Reads and checks are analysis, written as research. */
(function () {
  var K = window.KARASU, P = K.points, T = K.tickers, D = K.desks;
  var dod = "Defense Department daily contract announcements";
  function get(id) { return P.filter(function (x) { return x.id === id; })[0]; }
  /* put() turns a planned point live in place, or adds a new one */
  function put(p) { p.hot = true; for (var i = 0; i < P.length; i++) if (P[i].id === p.id) { p.ll = p.ll || P[i].ll; p.lab = p.lab || P[i].lab; P[i] = p; return; } p.lab = p.lab || p.name; P.push(p); }
  function patch(id, o) { var p = get(id); Object.keys(o).forEach(function (k) { p[k] = o[k]; }); }
  function tk(sym, n, s, g) { if (!T[sym]) T[sym] = { n: n, s: s, g: g }; }
  function fin(sym, asof, rev, revLabel, kpis, note) { var t = T[sym]; t.asof = asof; t.rev = rev; t.revLabel = revLabel; t.kpis = kpis; if (note) t.note = note; }

  /* ---- tickers */
  tk("LNG", "Cheniere Energy", "Gas exporter", "energy"); tk("NG", "Natural gas", "Futures", "futures"); tk("HE", "Lean hogs", "Futures", "futures");
  tk("FDX", "FedEx", "Parcels", "goods"); tk("UPS", "United Parcel Service", "Parcels", "goods");
  tk("NSC", "Norfolk Southern", "Railroad", "goods"); tk("CSX", "CSX", "Railroad", "goods"); tk("CP", "Canadian Pacific Kansas City", "Railroad", "goods");
  tk("AMKBY", "A.P. Moller-Maersk", "Ocean carrier", "goods"); tk("SFD", "Smithfield Foods", "Pork packing", "livestock");
  tk("LEU", "Centrus Energy", "Nuclear fuel", "contracts"); tk("RNMBY", "Rheinmetall", "Defense, Germany", "contracts"); tk("NOC", "Northrop Grumman", "Aerospace", "contracts");

  fin("LNG", "Q3 2026 · reported Oct 29th, 2026", 6170, "$6.17B", [["Revenue", "$6.17B", "Up 39% on the year."], ["Cargoes exported", "188", "A record. Up 15% on the year."], ["Net income", "$1.17B", "Attributable to the company. Up 12%."], ["2026 profit guidance", "$8.75B to $9.25B", "Adjusted EBITDA. Raised for the third quarter running."]],
    "Cheniere is the largest US exporter of liquefied gas by capacity. Its cargo count is a direct read on how much US gas leaves the country.");
  fin("FDX", "Quarter to Sep 30th, 2026 · reported Oct 28th, 2026", 22855, "$22.9B", [["Revenue", "$22.9B", "Up 12% on the year."], ["Adjusted operating income", "$1.20B", "Up 16%. Margin 5.3%."], ["Adjusted earnings per share", "$3.74", "Up 28%."], ["2026 earnings outlook", "$18.00 to $18.60", "Per share, adjusted. Raised."]],
    "Reported profit was held down by a $1.24B paper loss on the stake FedEx kept in its former freight unit.");
  fin("WMT", "Quarter to Oct 31st, 2026 · reported Nov 19th, 2026", 188800, "$188.8B", [["Revenue", "$188.8B", "Up 5.2% on the year."], ["US sales", "$125.0B", "Up 3.6%. Stores open a year: up 2.9%."], ["US online sales", "Up 23%", "The eleventh quarter in a row above 20%."], ["Full-year earnings outlook", "$2.84 to $2.89", "Per share, adjusted. Raised for the second time."]],
    "The largest importer in the country. Its sales are the check on whether record port volumes are being sold.");
  fin("PPC", "Quarter to Sep 27th, 2026 · reported Oct 28th, 2026", 4650, "$4.65B", [["Sales", "$4.65B", "Down from $4.76B a year earlier."], ["Adjusted EBITDA", "$316M", "Half the $633M of a year earlier."], ["Margin", "6.8%", "Down from 13.3%."], ["Net income", "$118M", "Down from $343M."]],
    "Chicken demand held. Supply outran it, and the margin halved.");
  fin("SFD", "Quarter to Sep 27th, 2026 · reported Oct 27th, 2026", 3437, "$3.44B", [["Sales", "$3.44B", "Down 8.3% on the year."], ["Adjusted operating profit", "$145M", "Down from $310M."], ["Fresh pork", "Lost $89M", "Operating loss, on lower pork and hog prices."], ["Packaged meats", "$230M", "Operating profit. Up from $226M."]],
    "Pork is the opposite of beef this year: hogs are plentiful and cheap.");
  fin("XOM", "Q3 2026 · reported Oct 30th, 2026", null, null, [["Earnings", "$15.4B", "Double the $7.5B of a year earlier."], ["Fuels business", "$9.1B", "Adjusted. Up from $4.1B the quarter before."], ["Oil and gas output", "4.50M barrels a day", "Flat on the quarter."], ["Production profit", "$7.3B", "Adjusted. Down from $9.2B on lower crude prices."]],
    "The same quarter hurt the wells and helped the refineries. Lower crude and dear fuel is a refiner's best case.");
  fin("LE", "USDA Cattle on Feed · released Nov 20th, 2026", null, null, [["On feed, Nov 1st, 2026", "11.59M head", "99% of a year earlier."], ["Placed in October", "1.89M", "93% of a year earlier. The fewest for any October since 1996."], ["Marketed in October", "1.62M", "95% of a year earlier."], ["The herd", "74-year low", "Fewer cattle exist to place on feed."]]);

  /* ---- a correction the newer results forced: dear beef helps chicken sell, but it did not protect chicken's margin */
  P.forEach(function (p) { (p.tied || []).forEach(function (t) { if (t[0] === "PPC" && t[1] === "+") { t[1] = "~"; t[2] = "Chicken producer. Shoppers do switch to chicken when beef is dear, but too much supply cut its margin in half last quarter."; } }); });

  /* ---- goods */
  put({ id: "longbeach", layer: "goods", name: "Port of Long Beach", lab: "Long Beach", ll: [-118.2, 33.76], when: "Nov 17th", detail: "937,715 TEUs in Oct",
    what: "937,715 container units in October, up 11.7% on the year and the port's second-busiest October. Imports rose nearly 15% to 461,909 units. Exports fell 6%. September was the busiest month in the port's history at 997,177 units.",
    src: "Port of Long Beach · briefed Nov 17th, 2026", tone: "bull", readLabel: "Confirms the import surge", weight: "Medium", horizon: "Weeks to a quarter",
    read: "The port next door to Los Angeles is telling the same story a few days later: imports up, exports down. Two ports with separate books agreeing makes the demand read harder to dismiss.",
    checks: ["November volume from both San Pedro Bay ports. One strong and one weak would point to cargo shifting, not demand.", "Through October the port had moved more than 8.6 million units, nearly 5% ahead of last year's record pace.", "Exports fell here too. Watch whether the fall widens."],
    tied: [["UNP", "+", "Railroad out of the port."], ["BRK.B", "+", "Owns BNSF, the other railroad serving the port."], ["JBHT", "+", "Moves containers by truck and rail."], ["ZIM", "+", "Ocean carrier on the Asia to US route."], ["MATX", "+", "Ocean carrier on the China to California route."], ["EXPD", "+", "Freight forwarder. Books the ocean space importers use."]],
    corr: [["la", "The port next door, same month"], ["unpq3", "The railroad that carries the boxes inland"], ["savannah", "The East Coast saw the same jump"]] });
  put({ id: "savannah", layer: "goods", name: "Port of Savannah", lab: "Savannah", when: "Nov 17th", detail: "565,366 TEUs in Oct",
    what: "565,366 container units in October, up 25% on the year and the second-highest month in the port's history. 160 ships called, up 5%.",
    src: "Georgia Ports Authority · reported Nov 17th, 2026", tone: "bull", readLabel: "Bullish for East Coast freight", weight: "Medium", horizon: "Weeks to a quarter",
    read: "The surge is not only a West Coast story. Savannah's railroads are CSX and Norfolk Southern, so this volume lands on the eastern networks. The port also says ocean carriers are returning to the Suez route, which cuts 10 to 12 days off the trip to Savannah.",
    checks: ["November volume. The port calls this an extended peak season, and a peak ends.", "Suez transits: if carriers keep returning, East Coast ports gain at the West Coast's expense.", "Ship calls rose 5% while boxes rose 25%. Watch whether ships keep arriving this full."],
    tied: [["CSX", "+", "Railroad serving the port."], ["NSC", "+", "Railroad serving the port."], ["JBHT", "+", "Moves containers by truck and rail."], ["KNX", "+", "Truckload carrier hauling imports inland."], ["EXPD", "+", "Freight forwarder. Books the ocean space importers use."]],
    corr: [["suez", "Carriers returning to this route shorten the trip here"], ["la", "The West Coast saw the same month"], ["longbeach", "Same month, other coast"]] });
  put({ id: "houstonport", layer: "goods", name: "Port of Houston", lab: "Port of Houston", when: "Oct 21st", detail: "376,419 TEUs in Sep",
    what: "376,419 container units in September, up 11% on the year. Loaded imports rose 16% to 174,189. Through nine months the port handled 3.35 million units, up 2%. A separate trade-data count found Houston added more import volume from September to October than any other top-ten US port, a rise of 26.7%.",
    src: "Port Houston · reported Oct 21st, 2026. October import count: Descartes", tone: "bull", readLabel: "Bullish for Gulf freight", weight: "Medium", horizon: "Weeks to a quarter",
    read: "Houston started the year slowly and is now catching up, with imports doing the lifting. US container imports as a whole set a record in October at 2,674,808 units, 16% above a year earlier, and Houston was the fastest riser among the big ports.",
    checks: ["The port's own October figure, due at its next commission meeting.", "Loaded exports rose only 2% in September. Exports are this port's base load.", "A record import month nationally invites a pullback. Compare November against October, not against last year."],
    tied: [["UNP", "+", "Railroad serving the port."], ["BRK.B", "+", "Owns BNSF, which also serves the port."], ["KNX", "+", "Truckload carrier hauling imports inland."], ["JBHT", "+", "Moves containers by truck and rail."], ["EXPD", "+", "Freight forwarder. Books the ocean space importers use."]],
    corr: [["la", "Same import wave, West Coast"], ["savannah", "Same import wave, East Coast"], ["panama", "Asia cargo reaches Houston through the canal"]] });
  put({ id: "panama", layer: "goods", name: "Panama Canal", when: "Oct 22nd", detail: "13,951 transits in a year",
    what: "13,951 ships crossed in the year to Sep 30th, up 4.1%. Tonnage rose 6.5% to 521 million canal tons, and revenue rose 16.6% to $6.6B. The largest locks carried 52% of the tonnage. Limits set ahead of a dry spell were lifted in late September.",
    src: "Panama Canal Authority · fiscal 2026 results, reported Oct 22nd, 2026", tone: "bull", readLabel: "Confirms open trade lanes", weight: "Medium", horizon: "Months",
    read: "A canal running near full with its limits lifted removes one of the two detours that pushed Asian cargo toward California. Energy ships and container ships drove the growth. For Gulf and East Coast ports that is a tailwind. For Los Angeles and Long Beach it takes away part of the reason volume surged.",
    checks: ["The lake that feeds the locks, through the dry season that starts in January.", "Daily transits: the canal has been running about 33 to 35 a day.", "Whether West Coast port volume eases as this canal and Suez both clear."],
    tied: [["LNG", "+", "US gas cargoes bound for Asia cross here."], ["CSX", "+", "Eastern railroad. Gains when Asian cargo lands on the East Coast."], ["NSC", "+", "Eastern railroad. Gains when Asian cargo lands on the East Coast."], ["UNP", "~", "Western railroad. Less cargo diverted to California means fewer boxes on its trains."], ["ZIM", "~", "Ocean carrier. Shorter routes free up ships, which pulls freight rates down."]],
    corr: [["la", "A clear canal takes diverted cargo back from Los Angeles"], ["houstonport", "Asia cargo reaches Houston this way"], ["savannah", "And Savannah"], ["sabine", "US gas cargoes bound for Asia cross here"]] });
  put({ id: "rotterdam", layer: "goods", name: "Port of Rotterdam", lab: "Rotterdam", when: "Oct 2026", detail: "323.2M tonnes in 9 months",
    what: "323.2 million tonnes of cargo in the first nine months of 2026, up 0.9% on the year. Liquid bulk rose 3.1% and crude oil 2.1%. Container transshipment, boxes that change ships here, fell 20%.",
    src: "Port of Rotterdam Authority · nine-month figures, Oct 2026", tone: "open", readLabel: "Two-sided", weight: "Low", horizon: "Months",
    read: "Europe's largest port is flat overall, with energy cargo up and container relays down sharply. The port tied higher oil cargo in the first half to the closure of the Strait of Hormuz. One reading of the drop in relays: carriers are rearranging their networks as they return to the Suez route.",
    checks: ["Full-year figures, due early in 2027.", "Whether container relays recover as Suez services return. If not, the boxes moved to another hub.", "Factory output in Germany and its neighbours. The port links weak chemical cargo to it."],
    tied: [["SHEL", "~", "Runs a large refinery inside the port."], ["BP", "~", "Runs a refinery inside the port."], ["AMKBY", "~", "Maersk. Runs a terminal here and is moving ships back to the Suez route."]],
    corr: [["suez", "Carriers returning to Suez reshuffle which hub they use"], ["hormuz", "The port tied higher oil cargo to the Hormuz closure"]] });
  put({ id: "singapore", layer: "goods", name: "Port of Singapore", lab: "Singapore", when: "Nov 2026", detail: "3.96M TEUs in Oct",
    what: "3.96 million container units in October, up 3.5% from September. Ships took on 5.31 million tonnes of fuel, the most of any month this year, and fuel stops passed 4,000 in a month for the first time in records back to 2011. Ship fuel averaged $929 a tonne, against $463 a year earlier.",
    src: "Maritime and Port Authority of Singapore, October data · fuel price: Ship & Bunker", tone: "open", readLabel: "Busy, and costly to run", weight: "Medium", horizon: "Months",
    read: "The world's largest refuelling stop is a count of ships in motion, and October was its fullest month of the year. The same data carries a warning: fuel costs twice what it did a year ago. Carriers are moving more and paying far more to do it, so volume and profit can part ways.",
    checks: ["Fuel price against freight rates. Rates falling while fuel stays high is the squeeze.", "November throughput, to see whether October was a peak.", "Tanker tonnage calling here rose 10.6% on the year. Watch whether that holds."],
    tied: [["ZIM", "~", "Ocean carrier. Fuel is its largest running cost and has doubled. Surcharges recover part of it."], ["MATX", "~", "Ocean carrier. Same fuel bill."], ["AMKBY", "~", "Maersk. Same fuel bill, on a far larger fleet."], ["FRO", "~", "Tanker owner. Pays for the same fuel, but long detours lift its day rates."]],
    corr: [["malacca", "The strait ships use to reach it"], ["hormuz", "Why fuel costs what it does"], ["suez", "Shorter routes burn less of it"]] });
  put({ id: "memphis", layer: "goods", name: "Memphis, TN · FedEx results", lab: "FedEx", when: "Oct 28th", detail: "revenue up 12%",
    what: "FedEx revenue rose 12% to $22.9B in the quarter to Sep 30th. Adjusted operating income rose 16% to $1.20B. The company cited higher prices per package, more packages and more international exports, and raised its full-year earnings outlook to $18.00 to $18.60 a share.",
    src: "FedEx results · reported Oct 28th, 2026", tone: "bull", readLabel: "Confirms goods demand", weight: "Medium", horizon: "A quarter",
    read: "Parcels are the last leg of the trip that starts at the ports. More packages at higher prices says the goods arriving are being sold, not just stored. The company also flagged higher wage, transport and fuel costs, so the margin gain is thinner than the sales gain.",
    checks: ["Holiday quarter volume, the heaviest of the year.", "Adjusted operating margin was 5.3%. Rising costs could give that back.", "UPS results for the same quarter. One carrier gaining can be the other losing."],
    tied: [["FDX", "+", "Its own results."], ["UPS", "~", "Rival. Shares the same demand and competes for the same packages."]],
    corr: [["la", "Where the goods come ashore"], ["bentonville", "The retailer's sales say the same"]] });
  put({ id: "bentonville", layer: "goods", name: "Bentonville, AR · Walmart results", lab: "Walmart", ll: [-94.21, 36.37], when: "Nov 19th", detail: "US online sales up 23%",
    what: "Walmart revenue rose 5.2% to $188.8B in the quarter to Oct 31st. US sales rose 3.6% to $125.0B, with online sales up 23%. Sales at US stores open a year rose 2.9%. The company raised its full-year outlook for the second time.",
    src: "Walmart results · reported Nov 19th, 2026", tone: "bull", readLabel: "Confirms the shelves are selling", weight: "High", horizon: "A quarter",
    read: "The open question on the port data is whether record imports turn into sales or into markdowns. The largest importer in the country just reported sales growth and a higher outlook, which answers it for now. The softer note: growth at existing stores slowed from 4.5% a year earlier.",
    checks: ["Holiday quarter results, due in February.", "Target and Home Depot for the same quarter. Walmart can gain share while the shelf as a whole is flat.", "Inventory against sales. Stock growing faster than sales is how markdowns start."],
    tied: [["WMT", "+", "Its own results."], ["TGT", "~", "Rival. Walmart says it is taking market share."], ["AMZN", "~", "Rival online. Walmart's US online sales grew 23%."], ["JBHT", "+", "Hauls retail imports inland."]],
    corr: [["la", "The imports that fill these shelves"], ["longbeach", "The same imports, next door"], ["memphis", "Parcels show the same demand"]] });
  put({ id: "chicago", layer: "goods", name: "Chicago rail hub · merger review", lab: "Chicago rail", when: "Aug 18th", detail: "ruling after May 2027",
    what: "Federal regulators set the schedule for reviewing Union Pacific's purchase of Norfolk Southern on Aug 18th. Final briefs are due May 28th, 2027, with a public hearing before that. On Nov 9th, shipper groups backed a rival railroad's request to end the review.",
    src: "Surface Transportation Board · decision of Aug 18th, 2026", tone: "open", readLabel: "Unresolved", weight: "High", horizon: "Months to a year",
    read: "This would join a western and an eastern railroad into the first coast-to-coast line, and Chicago is where the two networks meet. The schedule means no ruling before mid-2027. Until then both companies carry the cost and distraction of a deal that may not close.",
    checks: ["The public hearing, some time after Mar 29th, 2027.", "Conditions the board attaches. Approval with heavy conditions can be worth less than it looks.", "Filings from the other large railroads and from shippers, which show how hard the deal is being fought."],
    tied: [["UNP", "~", "The buyer."], ["NSC", "~", "The target."], ["CSX", "~", "The other eastern railroad. A merged rival changes its position."], ["BRK.B", "~", "Owns BNSF, the other western railroad."], ["CP", "~", "Rival railroad that asked regulators to end the review."]],
    corr: [["unpq3", "The buyer's latest results"], ["savannah", "A port both eastern railroads serve"]] });
  put({ id: "suez", layer: "goods", name: "Suez Canal", when: "Nov 5th", detail: "1,490 ships in Oct",
    what: "1,490 ships crossed in October carrying 88 million net tonnes, the busiest month since the Red Sea crisis began in late 2023. In early October, container ship capacity through the canal was back above half its 2023 level.",
    src: "Suez Canal Authority, October traffic · container share: BIMCO", tone: "open", readLabel: "Good for shippers, hard on carriers", weight: "High", horizon: "Months",
    read: "For almost three years most container ships went around Africa instead. By one industry estimate that detour soaked up about a tenth of the world's container ship capacity. As ships come back to the short route, that capacity is released, trips get faster and freight rates tend to fall. Importers gain. Ocean carriers lose pricing power.",
    checks: ["Weekly container capacity through the canal against the 2023 level.", "Freight rates on Asia to Europe routes, where the released ships show up first.", "A new attack on shipping in the Red Sea would reverse this quickly."],
    tied: [["ZIM", "-", "Ocean carrier. More ships free means lower freight rates."], ["AMKBY", "-", "Maersk. Returning to the canal itself, into a market with spare ships."], ["MATX", "~", "Pacific carrier. Less exposed, but freight rates move together."], ["WMT", "+", "Importer. Faster and cheaper ocean freight."], ["TGT", "+", "Importer. Faster and cheaper ocean freight."], ["HD", "+", "Importer. Faster and cheaper ocean freight."], ["STNG", "~", "Tanker owner. Shorter routes mean fewer ship-days of demand."]],
    corr: [["bab", "The southern gate of the same route"], ["cape", "The detour ships are leaving"], ["savannah", "Says the return cuts 10 to 12 days off its trips"], ["rotterdam", "Where the reshuffle shows up in Europe"]] });

  /* ---- energy */
  put({ id: "sabine", layer: "energy", name: "Sabine Pass gas terminal", lab: "Sabine Pass", when: "Oct 29th", detail: "188 cargoes, a record",
    what: "Cheniere exported a record 188 cargoes of liquefied gas in the third quarter, up 15% on the year. Sabine Pass shipped 104 of them, the same as a year earlier. The growth came from the company's Texas terminal, where the last unit of an expansion was finished. The company raised its full-year profit guidance.",
    src: "Cheniere Energy and Cheniere Partners results · reported Oct 29th, 2026", tone: "bull", readLabel: "Bullish for US gas exports", weight: "High", horizon: "Quarters",
    read: "Sabine Pass is running flat out, so its count does not move. The record came from new capacity elsewhere on the Gulf Coast. Every cargo is US gas leaving the country, which adds steady demand for gas at home. Disrupted Middle East supply has added to the pull on US cargoes.",
    checks: ["Gas flowing into the export terminals, published daily by pipeline operators.", "Ras Laffan in Qatar: a full return of Gulf gas exports would ease the pull on US cargoes.", "Panama Canal slots, which set how fast cargoes reach Asia."],
    tied: [["LNG", "+", "The exporter. A record quarter and a higher guide."], ["NG", "+", "US natural gas futures. Exports add demand at home."], ["XOM", "+", "Part owner of Golden Pass, the new export terminal next door."]],
    corr: [["raslaffan", "The Gulf supplier whose disruption lifted demand"], ["henryhub", "Where US gas is priced"], ["panama", "The shortcut to Asia"]] });
  put({ id: "houstonship", layer: "energy", name: "Houston Ship Channel", lab: "Houston Channel", when: "Oct 30th", detail: "refineries at 100%",
    what: "ExxonMobil ran the crude units at its US Gulf Coast refineries at 100% of capacity in the third quarter. Its fuels business earned $9.1B, adjusted, against $4.1B the quarter before. Oil and gas output held at 4.50 million barrels a day, while profit from producing it fell to $7.3B from $9.2B.",
    src: "ExxonMobil results · reported Oct 30th, 2026", tone: "bull", readLabel: "Bullish for refiners", weight: "High", horizon: "A quarter",
    read: "The crude price fell during the quarter, yet fuel margins widened. That gap is what a refinery earns, and it more than doubled this company's fuels profit in three months. The lesson for the map: one quarter hurt the wells and helped the refineries at the same time.",
    checks: ["Refining margins week by week. They move faster than any quarterly report.", "Valero and Marathon results for the same quarter should show the same lift.", "Diesel: the company reported its second-highest diesel output on record from these plants."],
    tied: [["XOM", "+", "Its own results. Fuels profit more than doubled on the quarter."], ["VLO", "+", "Refiner on the same coast, selling into the same margins."], ["MPC", "+", "Refiner selling into the same margins."], ["DAL", "-", "Airline. A wide refining margin keeps jet fuel dear even when crude falls."]],
    corr: [["hormuz", "The disruption that tightened fuel supply"], ["cushing", "Where US crude is priced and stored"], ["vienna", "Producers holding output steady"]] });
  put({ id: "vienna", layer: "energy", name: "Vienna · OPEC+ decision", lab: "OPEC+", ll: [16.37, 48.21], when: "Nov 1st", detail: "output held through Dec",
    what: "Seven core OPEC+ members, led by Saudi Arabia and Russia, agreed on Nov 1st to keep their required output unchanged through December. It is the fourth month in a row at the level first set for September. The full group meets on Nov 29th.",
    src: "OPEC statement · Nov 1st, 2026. Output figure: OPEC data for August, reported by Reuters", tone: "open", readLabel: "Unresolved", weight: "Medium", horizon: "Weeks",
    read: "The targets matter less than usual. Gulf producers have been pumping well below them since the conflict began: in August the seven pumped about 25 million barrels a day, roughly 5 million below their level before it. Holding the target changes little on the water. The real signal is when exports through Hormuz recover, which this map tracks from the ships.",
    checks: ["The Nov 29th meeting, where the group is expected to set its 2027 framework.", "Actual output against the target. The gap, not the target, is the story.", "A review of members' production capacity, which will shape next year's quotas."],
    tied: [["BZ", "~", "The target is unchanged. Actual Gulf output moves the price."], ["CL", "~", "US crude moves with Brent."], ["XOM", "~", "Producer. Its profit follows the crude price."], ["CVX", "~", "Producer. Its profit follows the crude price."], ["COP", "~", "Producer. Its profit follows the crude price."]],
    corr: [["hormuz", "Where the missing barrels would have to pass"], ["rastanura", "Saudi Arabia's main export terminal"], ["houstonship", "Refiners gained while producers held back"]] });

  /* ---- livestock */
  var cofSrc = "USDA Cattle on Feed · released Nov 20th, 2026. State head count from the Nov 2025 report";
  patch("ne", { when: "Nov 20th", detail: "placements down 11.6%", src: cofSrc,
    what: "Nebraska feedyards took in 495,000 cattle in October, 11.6% fewer than a year earlier. Nationally 1.89 million were placed, the fewest for any October since records began in 1996, and 11.59 million were on feed on Nov 1st, down 1%. The latest state count on file is 2.64 million head on Nov 1st, 2025.",
    read: "Fewer cattle going in now means fewer coming out in spring. Placements have set a record low for their month four times running, and this count came in below what analysts expected. Nebraska's drop was steeper than Kansas's or Texas's.",
    checks: ["December's report. A fifth record-low month would confirm it.", "Watch Nebraska packing plants. A closure there already cut 7 to 8% of capacity.", "Mexican cattle are crossing the border again. Enough of them would add supply."] });
  patch("ks", { when: "Nov 20th", detail: "placements down 9.9%", src: cofSrc,
    what: "Kansas feedyards took in 410,000 cattle in October, 9.9% fewer than a year earlier. The latest state count on file is 2.46 million head on Nov 1st, 2025.",
    read: "Part of the same national picture: 11.59 million head on feed on Nov 1st, down 1%, and the fewest October placements since records began in 1996. Tight supply supports cattle prices.",
    checks: ["State counts in the December report.", "Compare placements here with Nebraska and Texas."] });
  patch("tx", { when: "Nov 20th", detail: "placements down 4.9%", src: cofSrc,
    what: "Texas feedyards took in 390,000 cattle in October, 4.9% fewer than a year earlier, the smallest drop of the three largest states. The latest state count on file is 2.63 million head on Nov 1st, 2025.",
    read: "Texas yards are closest to the Mexican border and were hit first when cattle imports were halted. The border began reopening in August, and Texas placements fell less than Nebraska's or Kansas's in October. That fits Mexican cattle starting to arrive, though one month does not prove it.",
    checks: ["Head of Mexican cattle crossing each month, against a plan for up to 80,000.", "Whether Texas placements turn positive before the other states do."] });
  patch("border", { when: "Oct 26th", detail: "third crossing reopened", tone: "open", readLabel: "Easing, slowly", weight: "Medium", horizon: "Months",
    what: "The United States began letting Mexican cattle back in on Aug 24th, after a ban that started in May 2025 over a livestock parasite. Three border crossings have reopened: Douglas, Arizona on Aug 24th, Santa Teresa, New Mexico on Sep 24th and Columbus, New Mexico on Oct 26th. Nogales, Arizona is scheduled for Nov 30th.",
    src: "USDA announcements, reported by DTN and RFD-TV · latest Nov 2nd, 2026",
    read: "The supply line that was shut for more than a year is opening one gate at a time. It has not yet shown up in the feedyard count: October placements were still the lowest on record for the month. No Texas crossing is on the reopened list so far.",
    checks: ["The Nov 30th reopening at Nogales, which depends on inspections.", "Head of cattle crossing each month. The plan allows up to 80,000 a month in time.", "A new parasite case near the border would close the gates again."],
    tied: [["GF", "-", "Feeder cattle futures. More calves arriving eases the shortage. Futures fell sharply when the reopening was announced."], ["LE", "-", "Live cattle futures fell with them."], ["TSN", "+", "Packer. More cattle in time means lower costs."], ["JBS", "+", "Packer. More cattle in time means lower costs."]],
    corr: [["tx", "The yards nearest the border"], ["ne", "The record-low placements it has not yet moved"], ["brazil", "Beef is arriving from Brazil in the meantime"]] });
  patch("tsnq4", { read: "This is the cattle shortage showing up in a company's accounts. Scarce cattle cost more than packers can pass on, so the squeeze lands on Tyson's beef margin. The feedyard counts on this map pointed here, and the results agree." });
  put({ id: "ppcq3", layer: "livestock", name: "Greeley, CO · Pilgrim's results", lab: "Pilgrim's", ll: [-104.71, 40.42], when: "Oct 28th", detail: "profit down by half",
    what: "Pilgrim's Pride sales were $4.65B in the quarter to Sep 27th, against $4.76B a year earlier. Adjusted profit before interest, tax and depreciation fell to $316M from $633M, and the margin to 6.8% from 13.3%. Net income was $118M, down from $343M.",
    src: "Pilgrim's Pride results · reported Oct 28th, 2026", tone: "bear", readLabel: "Bearish for chicken margins", weight: "Medium", horizon: "Quarters",
    read: "Dear beef was supposed to be good for chicken, and demand did hold. The trouble came from the other side: producers raised more birds than the market wanted, chicken prices fell and grain cost more. This corrects an easy assumption on this map. Dear beef helps chicken sell. It does not protect chicken's margin.",
    checks: ["Weekly hatchery data: eggs set and chicks placed show whether supply is being cut.", "The company expects supply and demand to rebalance into 2027. Watch whether prices agree.", "Its prepared foods unit grew. That is the part less tied to the commodity price."],
    tied: [["PPC", "-", "Its own results. Its US margin fell by more than half."], ["JBS", "-", "Parent company of Pilgrim's."], ["TSN", "~", "Its chicken unit sells into the same oversupplied market while its beef unit loses money."], ["MCD", "+", "Large chicken buyer. Cheaper chicken lowers menu costs."]],
    corr: [["tsnq4", "The beef side of the same counter"], ["georgia", "Where much of the country's chicken is raised"], ["sfdq3", "Pork had the same quarter"]] });
  put({ id: "sfdq3", layer: "livestock", name: "Smithfield, VA · Smithfield results", lab: "Smithfield", ll: [-76.63, 36.98], when: "Oct 27th", detail: "fresh pork lost $89M",
    what: "Smithfield Foods sales fell 8.3% to $3.44B in the quarter to Sep 27th. Its fresh pork unit swung to an $89M operating loss as hog and pork prices fell. Packaged meats earned $230M, a little more than a year earlier. Adjusted operating profit fell to $145M from $310M.",
    src: "Smithfield Foods results · reported Oct 27th, 2026", tone: "bear", readLabel: "Bearish for pork prices", weight: "Medium", horizon: "Quarters",
    read: "Pork is moving the opposite way to beef. Cattle are scarce and dear. Hogs are plentiful and cheap. The company says the price pressure runs through the fourth quarter. For a shopper facing dear beef, cheap pork and chicken are the way out, which is a slow drag on beef demand.",
    checks: ["The quarterly Hogs and Pigs report, for the size of the herd.", "Lean hog futures against the cost of feed.", "The company guides both hog production and fresh pork to about break even for the year."],
    tied: [["SFD", "-", "Its own results."], ["HE", "-", "Lean hog futures. The company reports sharply lower hog prices."], ["TSN", "~", "Has a pork unit facing the same prices."], ["KR", "+", "Grocer. Cheap pork gives shoppers an alternative to beef."]],
    corr: [["nchogs", "Where its hogs are raised"], ["iowa", "The largest hog state"], ["ppcq3", "Chicken had the same quarter"], ["tsnq4", "Beef is the opposite case"]] });
  put({ id: "brazil", layer: "livestock", name: "Brazil beef exports", lab: "Brazil beef", when: "Nov 9th", detail: "exports down 35.5%",
    what: "Brazil shipped 231,300 tonnes of beef in October, 35.5% less than a year earlier. China took just under 20% of it, against 53% a year before, after China capped imports with a quota. Sales to the United States rose 174% to 35,500 tonnes.",
    src: "ABIEC, Brazil's beef exporters association · reported Nov 9th, 2026", tone: "open", readLabel: "Two-sided", weight: "Medium", horizon: "Months",
    read: "The world's largest beef exporter lost its largest customer for most of the year and sent beef elsewhere, much of it to the United States. That is mostly lean beef for grinding, so it eases the shortage at the burger end of the US market. It does less for the steak end, where the cattle shortage bites hardest.",
    checks: ["China's quota resets on Jan 1st. Shipments to China already jumped in October as traders positioned for it.", "The US pause on its grinding-beef tariff is temporary. Its end would slow these imports.", "US ground beef prices against steak prices. The gap shows where imports are landing."],
    tied: [["JBS", "~", "Brazil's largest beef exporter. It loses China volume and gains US volume."], ["MCD", "+", "Large buyer of grinding beef. More imports ease its cost."], ["WEN", "+", "Burger chain. More grinding beef eases its cost."], ["LE", "~", "Live cattle futures. Imported beef softens the shortage at the margin, mostly at the cheap end."]],
    corr: [["border", "Mexican cattle are returning while Brazilian beef comes in"], ["tsnq4", "The US shortage these imports are filling"], ["ne", "Fewer US cattle on feed"]] });

  /* ---- contracts */
  put({ id: "fortworth", layer: "contracts", name: "Fort Worth, TX · LMT", lab: "Fort Worth · LMT", when: "May 18th", detail: "$879.1M", amt: "$879.1M", usd: 879.099, co: "LMT", payer: "US Navy",
    what: "Lockheed Martin received an $879.1M Navy order for the weapons hardware on the next two production lots of F-35 fighters: missile launchers, bomb racks, gun systems and pylons.",
    src: dod + " · May 18th, 2026", tone: "bull", readLabel: "Supportive for LMT", weight: "Low", horizon: "Years",
    read: "This is follow-on money, not a new program. The main contract for these two lots, up to 296 aircraft, was settled in September 2025. Orders like this one are how that agreement turns into funded work, piece by piece. Part of it is paid by foreign buyers.",
    checks: ["Deliveries. Payment follows delivery, and deliveries on these lots start in 2026.", "The next production lots, which set the line's rate into the 2030s.", "Size it against Lockheed's quarter before giving it weight."],
    tied: [["LMT", "+", "The awardee. Final assembly is in Fort Worth."], ["RTX", "+", "Its Pratt & Whitney unit makes the F-35 engine."], ["NOC", "+", "Builds the F-35's centre fuselage."], ["BAESY", "+", "Builds the rear fuselage and the electronic warfare system."]],
    corr: [["orlando", "Same company"], ["stratford", "Same company"], ["stlouis", "The rival fighter line"]] });
  put({ id: "stlouis", layer: "contracts", name: "St. Louis, MO · BA", lab: "St. Louis · BA", when: "Sep 29th", detail: "$2.38B", amt: "$2.38B", usd: 2380, co: "BA", payer: "US Air Force",
    what: "Boeing received a $2.38B Air Force contract for 22 more F-15EX fighters, bringing the total on order to 120. Engines are bought separately. A month earlier the Air Force gave Boeing a contract with a $131.23B ceiling to build, upgrade and support F-15s for the US and foreign buyers through 2037.",
    src: dod + " · Sep 29th, 2026", tone: "bull", readLabel: "Bullish for Boeing defense", weight: "Medium", horizon: "Years",
    read: "The $2.38B is money for jets. The $131B is a ceiling: the most that could be ordered under the agreement, with almost nothing committed on day one. Treat the first as an order and the second as permission. Boeing was also chosen for the Navy's next fighter on the same day, so St. Louis now has three fighter lines to staff.",
    checks: ["Orders actually placed against the $131B ceiling, and for which countries.", "The production rate. Boeing wants two F-15EX a month.", "A strike stopped this line for more than three months in 2025. Labor is the risk to delivery."],
    tied: [["BA", "+", "The awardee."], ["GE", "+", "Makes the F-15EX engine, bought under a separate contract."], ["BAESY", "+", "Makes the jet's electronic warfare system."]],
    corr: [["fortworth", "The rival fighter line"], ["tucson", "Missiles bought by the same service"]] });
  put({ id: "pascagoula", layer: "contracts", name: "Pascagoula, MS · HII", lab: "Pascagoula · HII", when: "Apr 28th", detail: "$282.9M", amt: "$282.9M", usd: 282.9, co: "HII", payer: "US Navy",
    what: "HII's Ingalls shipyard received a $282.9M Navy contract to lead the yard work on a new class of frigate: buying long-lead materials, finishing the design and starting pre-construction on the first ship. In June the same yard won planning work on amphibious ships worth up to $724M over seven years.",
    src: dod + " · Apr 28th, 2026", tone: "bull", readLabel: "Bullish for HII", weight: "Medium", horizon: "Years",
    read: "The dollar figure is small for a shipyard. The position is not. Being lead yard on a new class usually means building the first ships and shaping the design the rest follow. It was awarded without competition on urgency grounds, which says the Navy wants hulls quickly.",
    checks: ["The construction contract for the first ship. That is where the real money is.", "Whether a second yard is brought in to build the class.", "The work is due by April 2028. A slip there pushes the first ship back."],
    tied: [["HII", "+", "The awardee."], ["GD", "~", "Rival shipbuilder. A new class could be shared between yards."]],
    corr: [["hii", "Same company, the carrier yard"], ["groton", "Same company's share of the submarine award"]] });
  put({ id: "oakridge", layer: "contracts", name: "Oak Ridge, TN · enrichment awards", lab: "Oak Ridge · LEU", when: "Jan 5th", detail: "$900M", amt: "$900M", usd: 900, co: "LEU", payer: "US Energy Dept",
    what: "The Energy Department awarded $2.7B in three equal parts to rebuild US uranium enrichment. Centrus received $900M and signed the contract on Jul 1st. Orano received $900M toward a $5B plant at Oak Ridge. General Matter received $900M for a site in Kentucky. The money is paid as milestones are met.",
    src: "US Department of Energy · announced Jan 5th, 2026", tone: "bull", readLabel: "Bullish for US nuclear fuel", weight: "Medium", horizon: "Years",
    read: "This is a civilian award, and a reminder that the contract layer is not only weapons. The country enriches only part of its own reactor fuel and imports the rest. These awards pay toward plants that do not exist yet, so the value arrives over a decade and depends on the builders hitting their milestones.",
    checks: ["Milestone payments. The awards are released in stages, not up front.", "Centrus expects its first new capacity by 2029.", "Orders from reactor owners, which decide whether the plants pay once the federal money is spent."],
    tied: [["LEU", "+", "Awardee. Its contract is worth up to $1.07B with options."], ["BWXT", "~", "Nuclear fuel and components maker in the same supply chain."]],
    corr: [] });
  put({ id: "berlin", layer: "contracts", name: "Berlin · Germany government awards", lab: "Berlin · RNMBY", when: "Aug 17th", detail: "over €500M", amt: "over €500M", co: "RNMBY", payer: "German armed forces",
    what: "Germany's armed forces ordered 149 mobile rescue stations from Rheinmetall, worth over €500M. It follows two orders of about €1B each in the spring: digital soldier systems on Apr 27th and more than 2,000 military trucks on May 28th.",
    src: "Rheinmetall press release · Aug 17th, 2026", tone: "bull", readLabel: "Bullish for European defense", weight: "Medium", horizon: "Years",
    read: "Germany is buying in bulk and from one supplier, mostly by drawing on framework contracts signed earlier. That makes each order fast to place and easy to repeat. The pattern matters more than any single order: three large orders in under four months.",
    checks: ["Rheinmetall's order backlog at its next results.", "How much of each framework is still unused. That is the room left to order.", "Delivery. Most of the trucks were due before the end of 2026."],
    tied: [["RNMBY", "+", "The supplier."], ["BAESY", "~", "European defense peer. Benefits from the same budgets and competes for some of the same orders."]],
    corr: [["brussels", "Alliance spending targets drive these budgets"], ["london", "Another European buyer"]] });

  /* ---- the feed, newest first */
  var old = {}; K.feed.forEach(function (f) { old[f[5] + "|" + f[0]] = f; });
  function keep(id, when) { return old[id + "|" + when]; }
  K.feed = [
    ["Nov 20th", "livestock", "Feedyards take in the fewest cattle for any October since 1996", "bull", "Bullish for cattle", "ne"],
    keep("hormuz", "Nov 19th"),
    ["Nov 19th", "goods", "Walmart lifts its outlook as US online sales grow 23%", "bull", "Confirms", "bentonville"],
    ["Nov 17th", "goods", "Port of Savannah handles 565,366 container units in October, up 25%", "bull", "Bullish", "savannah"],
    ["Nov 17th", "goods", "Port of Long Beach posts its second-busiest October: 937,715 container units", "bull", "Confirms", "longbeach"],
    keep("tsnq4", "Nov 16th"), keep("la", "Nov 12th"), keep("hormuz", "Nov 10th"),
    ["Nov 9th", "livestock", "Brazil's beef exports fall 35.5% as China's quota bites, while sales to the US nearly triple", "open", "Two-sided", "brazil"],
    ["Nov 5th", "goods", "Suez Canal logs 1,490 ships in October, its busiest month since the Red Sea crisis began", "open", "Two-sided", "suez"],
    keep("albateen", "Nov 4th"),
    ["Nov 2026", "goods", "Singapore fuel sales hit a 2026 high with ship fuel at twice last year's price", "open", "Two-sided", "singapore"],
    ["Nov 1st", "energy", "OPEC+ core members hold output steady through December", "open", "Unresolved", "vienna"],
    ["Oct 30th", "energy", "ExxonMobil runs its Gulf Coast refineries flat out as fuel margins widen", "bull", "Bullish for refiners", "houstonship"],
    ["Oct 29th", "energy", "Cheniere exports a record 188 cargoes of liquefied gas in a quarter", "bull", "Bullish", "sabine"],
    ["Oct 28th", "goods", "FedEx revenue rises 12% and the company lifts its outlook", "bull", "Confirms", "memphis"],
    ["Oct 28th", "livestock", "Pilgrim's Pride profit halves as too much chicken reaches the market", "bear", "Bearish", "ppcq3"],
    ["Oct 27th", "livestock", "Smithfield's fresh pork unit swings to an $89M loss on falling hog prices", "bear", "Bearish", "sfdq3"],
    ["Oct 26th", "livestock", "A third border crossing reopens to Mexican cattle", "open", "Easing, slowly", "border"],
    keep("unpq3", "Oct 22nd"),
    ["Oct 22nd", "goods", "Panama Canal ends its year with 13,951 transits, up 4.1%", "bull", "Confirms", "panama"],
    ["Oct 2026", "goods", "Rotterdam cargo edges up 0.9% while container relays drop 20%", "open", "Two-sided", "rotterdam"],
    ["Sep 29th", "contracts", "Boeing wins $2.38B for 22 more F-15EX fighters", "bull", "Bullish", "stlouis"],
    keep("tucson", "Sep 28th"), keep("hii", "Sep 2026"), keep("stratford", "Sep 18th"),
    ["Aug 18th", "goods", "Regulators set a 2027 timetable for the Union Pacific and Norfolk Southern merger", "open", "Unresolved", "chicago"],
    ["Aug 17th", "contracts", "Germany orders 149 mobile rescue stations from Rheinmetall, worth over €500M", "bull", "Bullish", "berlin"],
    keep("groton", "Jul 29th"),
    ["Jul 1st", "contracts", "Centrus signs its $900M uranium enrichment contract with the Energy Department", "bull", "Bullish", "oakridge"],
    ["May 18th", "contracts", "Lockheed gets $879M to arm the next two lots of F-35 fighters", "bull", "Supportive", "fortworth"],
    ["Apr 28th", "contracts", "Ingalls wins $283M to start work on the Navy's new frigate", "bull", "Bullish", "pascagoula"],
    keep("kbr", "Apr 20th")
  ].filter(Boolean);

  /* ---- desks */
  var L = D.livestock;
  L.kpis = [["On feed, Nov 1st, 2026", "11.59M head", "99% of a year earlier."], ["Placed in October", "1.89M", "93% of a year earlier. The fewest for any October since 1996."], ["Marketed in October", "1.62M", "95% of a year earlier."], ["Tyson beef unit, latest quarter", "Lost $171M", "Reported Nov 16th, 2026. Volume down 6%."]];
  L.bars = { title: "Cattle placed on feed in October 2026, by state", max: 600000, rows: [["Nebraska", 495000, "495,000 · down 11.6%"], ["Kansas", 410000, "410,000 · down 9.9%"], ["Texas", 390000, "390,000 · down 4.9%"], ["Oklahoma", 50000, "50,000 · down 19.4%"]],
    note: "All four fell on the year. Nationally 1.89 million head were placed, the fewest for any October since records began in 1996. Source: USDA Cattle on Feed, released Nov 20th, 2026." };
  L.chain = [["The herd", "At a 74-year low", []], ["Feeder supply", "Border reopening in phases", ["GF"]], ["Feedyards", "11.59M head, 99% of last year", ["LE"]], ["Packers", "Tyson beef unit lost $171M", ["TSN", "JBS"]], ["Menus and shelves", "Beef is dear, chicken and pork are cheap", ["TXRH", "DRI", "MCD", "WEN", "KR", "PPC", "SFD"]]];
  L.drivers = [["The herd is at a 74-year low", "There are fewer cattle in the country to place on feed."], ["Mexican cattle are returning, slowly", "Three border crossings have reopened since Aug 24th after a ban of more than a year. October placements were still a record low."], ["Packing capacity was cut", "A Tyson plant closure removed about 7 to 8% of capacity, so packers bid for fewer animals."], ["Chicken and pork went the other way", "Pilgrim's margin halved on oversupply and Smithfield's fresh pork unit lost $89M on cheap hogs."]];
  L.read.text = "Fewer cattle entering feedyards now means less beef in the months ahead. Tight supply supports cattle prices and squeezes the companies that buy cattle: packers first, then restaurants and grocers. Two things lean the other way: Mexican cattle are crossing the border again, and chicken and pork are cheap enough to pull shoppers away from beef.";
  L.checks = ["December's report: do placements set a fifth record low?", "Mexican cattle are crossing at three ports, with a fourth due Nov 30th. Volume, not the reopening itself, is what would weaken the read.", "Tyson's next beef result against its own guide shows whether the squeeze is easing."];
  L.tied = [["Futures", ["LE", "GF", "HE"]], ["Packers", ["TSN", "JBS", "SFD"]], ["Poultry", ["PPC"]], ["Restaurants", ["TXRH", "DRI", "MCD", "WEN"]], ["Grocery", ["KR"]]];
  D.goods.tied = [["Rail", ["UNP", "BRK.B", "CSX", "NSC", "CP"]], ["Trucking", ["JBHT", "KNX"]], ["Parcels", ["FDX", "UPS"]], ["Forwarding", ["EXPD"]], ["Ocean", ["ZIM", "MATX", "AMKBY"]], ["Retail", ["WMT", "TGT", "COST", "HD", "AMZN"]]];
  D.energy.tied.splice(1, 0, ["Gas", ["NG", "LNG"]]);
  D.contracts.tied = [["Missiles", ["RTX"]], ["Ships", ["HII", "GD", "BWXT", "CW"]], ["Aircraft and space", ["LMT", "GE", "BA", "LHX", "NOC"]], ["Software", ["PLTR"]], ["Services", ["VVX", "KBR", "BAESY"]], ["Nuclear fuel", ["LEU"]], ["Europe", ["RNMBY"]]];
  var aw = P.filter(function (p) { return p.layer === "contracts" && p.hot; }), cos = {}; aw.forEach(function (p) { if (p.co) cos[p.co] = 1; });
  D.contracts.kpis[0] = ["Awards on the map", String(aw.length), "Across " + Object.keys(cos).length + " companies, military and civilian."];
  D.contracts.kpis[2] = ["Shipbuilding", "$17.3B", "Three Navy awards to GD and HII."];

  /* ---- futures get their own symbol space. BZ, CL, LE, HE and NG are also listed companies, so a bare root was ambiguous. */
  var ren = {}; Object.keys(T).forEach(function (s) { if (T[s].g === "futures" && s.charAt(0) !== "/") ren[s] = "/" + s; });
  Object.keys(ren).forEach(function (s) { T[ren[s]] = T[s]; delete T[s]; });
  var fx = function (s) { return ren[s] || s; };
  P.forEach(function (p) { (p.tied || []).forEach(function (t) { t[0] = fx(t[0]); }); });
  Object.keys(D).forEach(function (k) { (D[k].tied || []).forEach(function (g) { g[1] = g[1].map(fx); }); (D[k].chain || []).forEach(function (c) { if (c[2]) c[2] = c[2].map(fx); }); });
})();
