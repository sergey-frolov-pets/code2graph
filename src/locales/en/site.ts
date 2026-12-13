import type { LocaleMessages } from "../types";

export const siteMessages = {
  "site.tagline": "Diagrams-as-Code Studio",
  "site.nav.features": "Features",
  "site.nav.converter": "Converter & AI",
  "site.nav.pwa": "PWA / Offline",
  "site.nav.formats": "Formats",
  "site.nav.faq": "FAQ",
  "site.nav.mcp": "MCP",
  "site.nav.github": "GitHub",
  "site.nav.discussions": "Discussions",
  "site.hero.askQuestion": "💬 Ask a question",
  "site.github.star": "Star",
  "site.github.starLabel": "Star code2graph on GitHub",
  "site.hero.viewOnGithub": "View on GitHub",

  "site.landingTitle": "Code2Graph",
  "site.landingSubtitle":
    "PWA studio for PlantUML, Mermaid, GraphML, WireMark, D2, and Structurizr. MCP for agents returns diagram source and an image.",
  "site.landingCtaApp": "Open editor",
  "site.landingCtaInstallPwa": "📲 Install PWA",
  "site.landingCtaRegister": "Sign up",
  "site.landingCtaLogin": "Sign in",
  "site.landingCtaTryFree": "Try for free",
  "site.landingCtaDemo": "Demo",

  "site.hero.title": "Text diagrams in the browser",
  "site.hero.subtitle":
    "Write a diagram and see it right away. PlantUML, Mermaid, GraphML, WireMark, D2, and Structurizr — including offline. MCP gives an agent the source and an image.",
  "site.offlineNote": "Editing and preview work without a network.",
  "site.languages.title": "Languages",
  "site.language.sites": "Sites",
  "site.language.libraries": "Libraries used in the app",
  "site.language.types": "Main diagram types",
  "site.language.diagramTypes": "Diagram types",
  "site.language.keywords": "Keywords",
  "site.language.example": "Example",
  "site.language.syntax": "Syntax",
  "site.language.preview": "How it looks: {title}",
  "site.language.previewFailed": "The sample could not be drawn",
  "site.primer.graphml.type.directed.title": "Directed graph",
  "site.primer.graphml.type.directed.summary":
    "Edges run from a source to a target. This is how Code2Graph draws GraphML by default.",
  "site.primer.graphml.type.undirected.title": "Undirected graph",
  "site.primer.graphml.type.undirected.summary":
    "Edges only connect nodes, with no direction.",
  "site.primer.wiremark.type.flow.title": "Linked screens",
  "site.primer.wiremark.type.flow.summary":
    "Several wireframes in one file, with to=#anchor jumps between them.",
  "site.primer.plantuml.kw.startuml":
    "@startuml and @enduml open and close the diagram.",
  "site.primer.plantuml.kw.participant":
    "A named lifeline. as gives it a short alias.",
  "site.primer.plantuml.kw.arrow": "A message: -> toward a participant, --> for the reply.",
  "site.primer.plantuml.kw.alt":
    "Mutually exclusive branches. else is the other branch, end closes the block.",
  "site.primer.plantuml.kw.note": "A note to the left, right, or over participants.",
  "site.primer.plantuml.kw.if":
    "An activity decision: then and else, closed with endif.",
  "site.primer.plantuml.kw.skinparam":
    "A shared style setting, such as the background color.",
  "site.primer.plantuml.syntax.sequence":
    "actor and participant name a lifeline, as is the short alias. A message is ->, a reply is -->, and the label follows the colon.",
  "site.primer.plantuml.syntax.class":
    "class opens a class; fields and methods sit inside the braces. A link is --> with multiplicity in quotes.",
  "site.primer.plantuml.syntax.activity":
    "start and stop are the ends. A step is :text;. A decision is if () then (), else, and endif.",
  "site.primer.plantuml.syntax.state":
    "[*] is the start and the end. A transition is -->, and the event label follows the colon.",
  "site.primer.plantuml.syntax.usecase":
    "actor and usecase declare the actor and the case. The link is -->, the direction is left to right direction.",
  "site.primer.plantuml.syntax.c4_context":
    "Person(), System(), and Rel() describe people, the system, and a link. The library is pulled in with !include.",
  "site.primer.mermaid.kw.participant":
    "A sequence participant. as replaces the visible label.",
  "site.primer.mermaid.kw.arrow":
    "A message: ->> is a solid arrow, -->> is a dotted reply.",
  "site.primer.mermaid.kw.alt":
    "Sequence branches. else is the other branch, end closes the block.",
  "site.primer.mermaid.kw.note": "A note to the right of a participant, or over several.",
  "site.primer.mermaid.kw.subgraph": "A group of flowchart nodes. Close it with end.",
  "site.primer.mermaid.kw.class": "A class with fields and methods inside classDiagram.",
  "site.primer.mermaid.kw.section": "A group of tasks on a Gantt chart.",
  "site.primer.mermaid.syntax.flowchart":
    "flowchart TD sets the direction. A step is [text], a decision is {text}, a start is ([text]). An arrow is -->, a branch label is |yes|.",
  "site.primer.mermaid.syntax.sequence":
    "sequenceDiagram opens the diagram. actor and participant with as name a lifeline. A request is ->>, a reply is -->>.",
  "site.primer.mermaid.syntax.class":
    "classDiagram opens the diagram. class Name { } holds +name type fields and methods. A link is -->.",
  "site.primer.mermaid.syntax.state":
    "stateDiagram-v2 opens the diagram. [*] is the start. A transition is -->, and the label follows the colon.",
  "site.primer.mermaid.syntax.er":
    "erDiagram opens the diagram. ||--o{ reads as one-to-many, and the role follows the colon.",
  "site.primer.mermaid.syntax.gantt":
    "gantt opens the chart. title is the heading, dateFormat is the date pattern, section is a group. A task is name :id, date, duration.",
  "site.primer.mermaid.syntax.mindmap":
    "mindmap opens the map. The root is root((topic)). Indentation sets the nesting.",
  "site.primer.mermaid.syntax.pie":
    "pie showData prints the numbers. title is the heading. A slice is \"name\" : number.",
  "site.primer.mermaid.syntax.journey":
    "journey opens the path. title is the heading, section is a stage. A task is name: score: role.",
  "site.primer.mermaid.syntax.gitgraph":
    "gitGraph opens the history. commit is a commit, branch is a branch, checkout switches, merge joins.",
  "site.primer.mermaid.syntax.timeline":
    "timeline opens the scale. title is the heading, section is a period. Events follow the colon.",
  "site.primer.mermaid.syntax.sankey":
    "sankey-beta opens the flows. Each line is source,target,weight. Node names may use any language; quote a name that contains a comma. Options are not CSV columns: set them in a config.sankey YAML header before the keyword (showValues, prefix, suffix, linkColor, nodeAlignment, width, height, useMaxWidth, nodeWidth, nodePadding, labelStyle, nodeColors).",
  "site.primer.mermaid.syntax.xychart":
    "xychart-beta opens the chart. x-axis is the categories, y-axis is the range, bar and line are series.",
  "site.primer.mermaid.syntax.block":
    "block-beta opens the blocks. columns sets how many columns. A block is id[\"label\"], a link is -->.",
  "site.primer.mermaid.syntax.c4_context":
    "C4Context opens the context. Person() and System() declare elements, Rel() is a link.",
  "site.primer.mermaid.syntax.requirement":
    "requirementDiagram opens the diagram. requirement { } is a requirement, element { } is an element, the link is satisfies.",
  "site.primer.mermaid.syntax.quadrant":
    "quadrantChart opens the quadrants. x-axis and y-axis are the axes, quadrant-1 … quadrant-4 are the names, a point is name: [x, y].",
  "site.primer.mermaid.syntax.architecture":
    "architecture-beta opens the diagram. group is a group, service is a service, a link is service:R --> L:service.",
  "site.primer.mermaid.syntax.packet":
    "packet-beta opens the packet. title is the heading. A field is a bit range and a label, for example 0-15: \"Source\".",
  "site.ext.mermaid.title": "Mermaid Ext extension",
  "site.ext.mermaid.lead":
    "Five diagram types that plain Mermaid does not have: waterfall, bubble, heatmap, org chart, and earned value. Drawn by a built-in engine, with no external services.",
  "site.ext.mermaid.note":
    "All five types are drawn by the built-in engine, with no external services. If the example below does not render in the editor, this build was made without the extension.",
  "site.ext.mermaid.type.waterfall": "Waterfall",
  "site.ext.mermaid.type.bubble": "Bubble",
  "site.ext.mermaid.type.heatmap": "Heatmap",
  "site.ext.mermaid.type.orgchart": "Org chart",
  "site.ext.mermaid.type.powermap": "Power map",
  "site.ext.mermaid.type.ev": "Earned value",
  "site.ext.mermaid.type.boxplot": "Box plot",
  "site.ext.mermaid.type.treemap": "Tree map",
  "site.ext.mermaid.type.radar": "Radar chart",
  "site.ext.mermaid.type.voronoi": "Voronoi tessellation",
  "site.ext.mermaid.type.clustered": "Series chart",
  "site.ext.mermaid.type.histogram": "Histogram",
  "site.ext.mermaid.desc.waterfall":
    "How a starting value turns into a total through + and − steps. Absolute columns start with =, several scenarios are declared with series. Axis breaks, black-and-white mode (mono and mono invert) and custom colours are supported.",
  "site.ext.mermaid.desc.bubble":
    "Three dimensions at once: x, y, and bubble size. Optionally BCG quadrants and color groups.",
  "site.ext.mermaid.desc.heatmap":
    "A value matrix with a color scale. Scale ranges are explicit, an empty cell (two separators in a row) is drawn gray.",
  "site.ext.mermaid.desc.orgchart":
    "A reporting tree with explicit edges: solid is the main line, dotted -.-> is a secondary manager. A block can set its fill (color) and its border (border, style). avatar turns on a photo or a male, female, or unknown silhouette. Several roots are gathered under an invisible root.",
  "site.ext.mermaid.desc.powermap":
    "A stakeholder power map on a reporting tree: role, influence, need for action, and attitude, plus counterparts from another company. Photos or bust silhouettes, a legend, and named influence arrows such as supporter and enemy.",
  "site.ext.mermaid.desc.ev":
    "Three cumulative curves by day: planned value PV, earned value EV, and actual cost AC. Plus SV and CV deviations in the legend.",
  "site.ext.mermaid.desc.boxplot":
    "Distribution across categories: minimum, lower and upper quartiles (Q1, Q3), median, maximum, mean, and outliers. Accepts either an explicit five-number summary or raw observations (values=).",
  "site.ext.mermaid.desc.treemap":
    "Hierarchical rectangle partitioning across groups and items proportional to numeric weight, with automatic percentage shares and colour shading.",
  "site.ext.mermaid.desc.radar":
    "Compares multiple series across radial axes from a shared center, with configurable grid rings, fill opacity, and custom colours.",
  "site.ext.mermaid.desc.voronoi":
    "Geometric partitioning of a plane into convex nearest-neighbor cells with colour groups and centroid labels.",
  "site.ext.mermaid.desc.clustered":
    "Bars for multiple series across categories, side by side or stacked, with overlay lines, horizontal levels, an axis break, CAGR callouts, a 90-degree rotation (rotate 90), a flipped vertical axis (invert y), and black-and-white mode (mono, mono invert).",
  "site.ext.mermaid.desc.histogram":
    "A histogram of numeric observations: automatic, counted, or explicit bins, a count or density scale, a fitted or given distribution curve (normal, lognormal, exponential, uniform, gamma, Weibull), mean, median, variance, and a Student-t confidence interval of the mean. Missing values, bad tokens, and outliers can be cleaned first.",
  "site.ext.mermaid.syntax.waterfall":
    "waterfall opens the chart. y sets the axis. = is an absolute column, + and - are a step, and the label follows the colon. axis y off hides the value axis and its grid, axis x off hides column labels, and grid off hides only the grid. gap 12 or gap 20% sets the space between bars. labels fontcolor auto picks a contrasting color for the surface under the text: the bar fill inside, the canvas outside. labels fontcolor #1f2328 sets a color. \\n in a label breaks the line.",
  "site.ext.mermaid.syntax.bubble":
    "bubble opens the chart. x, y, and size set the axes and the size. Inside data a point is name : x=, y=, size=. \\n in a name breaks the line.",
  "site.ext.mermaid.syntax.heatmap":
    "heatmap opens the map. x and y are the axis labels. Inside data a row is name : comma-separated numbers. \\n in a label breaks the line.",
  "site.ext.mermaid.syntax.orgchart":
    "orgchart opens the tree. A node is id [role\\nname] (\\n, <br> and | break the line, \\| stays a pipe, the box fits the text); color=#hex sets the fill, border=#hex and style=solid|dash|dot|dashdot set the border color and style. avatar 48 shows a photo box; gender=m|f|? picks a silhouette, photo= sets an image, avatar off hides the box. A solid edge is ->, a secondary manager is -.->. hide id1, id2 removes nodes together with their edges; a hidden team removes its nodes and its frame. On a team, label= is the same as title=. team id row or column says how that team's cards and nested teams are packed: in a row or in a column. A line may cross a team border, but it does not run along that border.",
  "site.ext.mermaid.syntax.powermap":
    "powermap opens the map. company names the company of the people on the cards. legend on|off draws the full key under the chart: role, influence, need for action, attitude, and the external-counterpart color. Line samples are only declared link styles; reporting lines stay out. lang ru sets the key language. avatar 48 or avatar off the photo box. A person is id [Name|Title] with role, influence, action, attitude, counterpart, gender, and photo. counterpart names people from another company, not colleagues on the cards. -> and -.-> are reporting lines. link name color=#hex style=solid|dash|dot|dashdot label=text defines a style; that label is legend text only. A -name-> B draws the arrow with no caption, A -name-> B label=text captions that arrow, A <-name-> B draws it both ways. comms on draws the table under the legend. The table title is Company plus the company name; the columns are Employee, Manager, Contacts, and Links. A link cell names the direction, the other person, the type, and the label. hide id1, id2 removes employees, teams and link types from the chart. A hidden team takes its employees, their links and its frame with it. On a team, label= is the same as title=. team id row or column says how that team's cards and nested teams are packed: in a row or in a column. A line may cross a team border, but it does not run along that border.",
  "site.ext.mermaid.syntax.ev":
    "ev opens the chart. days are the days, pv is the plan, ev is earned value, ac is actual cost. \\n in a day label breaks the line.",
  "site.ext.mermaid.syntax.boxplot":
    "boxplot opens the chart. Category row: Name : min=, q1=, median=, q3=, max= (or values=v1, v2, …) with optional color=#hex. \\n in a name breaks the line.",
  "site.ext.mermaid.syntax.treemap":
    "treemap opens the map. Row: Group / Item : weight [color=#hex]. labels controls value and percentage display. \\n in a name breaks the line.",
  "site.ext.mermaid.syntax.radar":
    "radar opens the chart. axes lists spoke labels, series Name : v1, v2, … defines a data series. \\n in a label breaks the line.",
  "site.ext.mermaid.syntax.voronoi":
    "voronoi opens the tessellation. Inside data a site is Name : x=, y=, group=, color=#hex. \\n in a name breaks the line.",
  "site.ext.mermaid.syntax.histogram":
    "histogram opens the chart (aliases hist and dist). series Name : v1, v2, … is one sample; an empty cell, na, n/a, null, none, nan, -, — or . is missing. bins auto, bins N, binwidth W, or bins a --> b, b --> c set the intervals. scale count or scale density sets the bar height. fit normal estimates a curve, curve weibull shape=1.6 scale=28 \"reference\" draws given parameters. stats lists mean median sd var ci and the other moments, ci 0.95 is the mean interval. labels above|inside|none, gap, colors, mono, rotate 90, fontsize, ratio, grid, axis x|y off, and line N \"label\" match the series chart.",
  "site.ext.mermaid.syntax.clustered":
    "series opens the chart. categories lists categories, series Name : v1, v2, … draws bars, and the name may be omitted (`series : v1, v2`); an empty slot, \"-\" or null skips a bar. line Label : v1, v2, … draws a line, and the label may be omitted (`line : v1, v2`) (a skipped slot joins the points on either side) with its label to the right of the plot; color and style=solid|dash|dot|dashdot set the stroke. line 160 \"plan\" draws a horizontal level (no colon). break 200 --> 700 cuts a span out of the axis. cagr is the CAGR from the first bar to the last, cagr 2, 7 joins those bars; format, prefix and label control the oval. format=\"±0.0%\" adds a plus only when the value is positive. Arrows that do not overlap share one level. Consecutive cagr lines apply to one series. stacked piles the series, stacked off puts bars side by side, rotate 90 turns the chart. invert y with rotate 90 places the first category at the bottom, and invert y off restores top-to-bottom order. y2 \"label\" 0 --> 40 draws a second scale (on the right, on top with rotate 90), and axis=y2 on a series, line, or level reads its values against that scale. axis y off, axis y2 off and axis x off hide that axis together with its grid. grid y2 10 draws the second scale's grid. stacked area draws filled bands, labels sum writes the part total above the stack, and gap 1 or gap 100% sets a gap as wide as a bar. labels fontcolor auto picks a contrasting color for the surface under the text. labels fontcolor #1f2328 sets a color. \\n in a label breaks the line.",
  "site.primer.graphml.kw.graphml":
    "The document root. The GraphML namespace is required.",
  "site.primer.graphml.kw.graph":
    "The graph itself. edgedefault is directed or undirected.",
  "site.primer.graphml.kw.node": "A vertex. id must be unique.",
  "site.primer.graphml.kw.edge": "An edge. source and target refer to node ids.",
  "site.primer.graphml.kw.key": "Declares an attribute for nodes or edges.",
  "site.primer.graphml.kw.data":
    "An attribute value. The visible label lives here, not in the id.",
  "site.primer.graphml.syntax.directed":
    "graphml is the root, graph edgedefault=\"directed\" is a directed graph. node is a vertex, edge source and target is an edge, data is the label.",
  "site.primer.graphml.syntax.undirected":
    "The same shape, with edgedefault=\"undirected\": an edge only connects nodes.",
  "site.primer.wiremark.kw.wireframe":
    "One screen. The name after # is the anchor other screens link to.",
  "site.primer.wiremark.kw.flow":
    "Connects several screens. LR draws the links left to right.",
  "site.primer.wiremark.kw.stack":
    "A column or a row. gap sets the spacing, indentation sets nesting.",
  "site.primer.wiremark.kw.typography":
    "Text. h4 and body1 pick the level, the quoted string is the label.",
  "site.primer.wiremark.kw.textfield":
    "An input. The label is quoted, settings such as required are not.",
  "site.primer.wiremark.kw.button":
    "A button. contained fills it, to=#id jumps to another screen.",
  "site.primer.wiremark.syntax.wireframe":
    "Wireframe #anchor opens a screen. Stack builds a column, Typography is text, TextField is an input, Button is a button.",
  "site.primer.wiremark.syntax.flow":
    "Flow LR links screens from left to right. to=#anchor on a button jumps to another Wireframe.",
  "site.primer.d2.kw.direction":
    "Layout direction: down, right, left, or up.",
  "site.primer.d2.kw.shape":
    "Node shape: person, cylinder, class, sql_table, sequence_diagram.",
  "site.primer.d2.kw.arrow": "A link between nodes. The label follows the colon.",
  "site.primer.d2.kw.style": "Node styling: fill, stroke, and font.",
  "site.primer.d2.kw.constraint":
    "A SQL column constraint: primary_key, foreign_key, or unique.",
  "site.primer.d2.syntax.flowchart":
    "direction sets the layout. shape: person and shape: cylinder are node shapes. A link is -> with a label after the colon.",
  "site.primer.d2.syntax.sequence":
    "shape: sequence_diagram turns the block into a sequence. Participants are nested nodes, a message is ->.",
  "site.primer.d2.syntax.class":
    "shape: class turns the block into a class. Fields and methods are lines inside the block, a link is ->.",
  "site.primer.d2.syntax.er":
    "shape: sql_table turns the block into a table. constraint: primary_key and foreign_key mark keys, a link is field -> field.",
  "site.primer.d2.syntax.architecture":
    "Nested blocks group nodes. shape sets the form, -> is a labeled link.",
  "site.primer.structurizr.kw.workspace":
    "The document root: a name and a short description of the model.",
  "site.primer.structurizr.kw.person": "A person who uses the system.",
  "site.primer.structurizr.kw.softwareSystem": "A software system in the model.",
  "site.primer.structurizr.kw.container":
    "An application or data store inside a system. The third argument is the technology.",
  "site.primer.structurizr.kw.arrow":
    "Who calls whom. The relationship label is quoted.",
  "site.primer.structurizr.kw.views": "Which views to draw from the model.",
  "site.primer.structurizr.kw.autolayout":
    "Automatic view layout: tb is top to bottom, lr is left to right.",
  "site.primer.structurizr.syntax.c4_context":
    "workspace opens the document. person and softwareSystem describe the model, -> is a relationship, systemContext and autolayout build the view.",
  "site.primer.structurizr.syntax.c4_container":
    "container inside softwareSystem is an application. A container view and include * collect the containers.",
  "site.primer.structurizr.syntax.component":
    "component inside container describes a module. A component view draws that container.",
  "site.primer.structurizr.syntax.deployment":
    "deploymentEnvironment and deploymentNode describe the environment. containerInstance places a container on a node, a deployment view draws the diagram.",
  "site.stackLead": "Interface:",
  "site.hero.ctaPrimary": "Open editor without sign-up",
  "site.hero.ctaSecondary": "📲 Install on desktop / phone",
  "site.hero.trustOffline":
    "📶 Works offline: core features and the converter are available without internet.",
  "site.hero.trustAi":
    "🤖 AI & Wizard: generate diagrams from text or through a guided step-by-step flow.",
  "site.hero.trustConverter":
    "🔄 3-in-1 Converter: instant translation between PlantUML, Mermaid, and GraphML.",
  "site.hero.trustPwa":
    "💻 PWA App: install on Windows, macOS, Linux, iOS, and Android.",

  "site.pillars.title": "Everything for Diagrams-as-Code in one autonomous app",
  "site.pillars.item1.title": "🤖 Smart creation (AI & Wizard)",
  "site.pillars.item1.text":
    "Don't want to write syntax by hand? Describe your architecture in plain text for the AI assistant or answer the step-by-step Wizard questions. Get clean, valid diagram code in seconds.",
  "site.pillars.item2.title": "⚡️ Conversion & editing (Live Editor)",
  "site.pillars.item2.text":
    "A convenient online editor with instant preview. Convert PlantUML to Mermaid, Mermaid to GraphML, and back in one click. Forget compatibility issues between Notion, GitHub, and Draw.io.",
  "site.pillars.item3.title": "📲 PWA, offline mode, and storage",
  "site.pillars.item3.text":
    "Install Code2Graph as a native app on your laptop or tablet. Your work and projects are saved locally and in the cloud, so you can design architecture on a plane or without connectivity.",

  "site.deepDive.title": "Full control over your architecture documentation",
  "site.deepDive.item1.title": "🔄 Bidirectional format converter",
  "site.deepDive.item1.text":
    "Move legacy GraphML diagrams to modern Mermaid or PlantUML standards without losing links, nodes, or logical structure.",
  "site.deepDive.item2.title": "📝 Powerful live editor",
  "site.deepDive.item2.text":
    "Syntax highlighting, hints, and autocomplete. Instant rendering without delays.",
  "site.deepDive.item3.title": "☁️ Storage and local access",
  "site.deepDive.item3.text":
    "Save diagrams in a private library. Automatic PWA cache for safe offline work.",
  "site.deepDive.item4.title": "📤 One-click export",
  "site.deepDive.item4.text":
    "Download diagrams as vector (SVG) or raster (PNG). Copy ready code to the clipboard for Markdown / Confluence.",

  "site.formats.title": "One tool for all key standards",
  "site.formats.colFormat": "Format",
  "site.formats.colPurpose": "Purpose",
  "site.formats.colFeatures": "Code2Graph capabilities",
  "site.formats.plantuml.purpose": "Complex UML, sequence, class, and state diagrams",
  "site.formats.plantuml.features": "Editing, AI generation, conversion to Mermaid/GraphML",
  "site.formats.plantuml.summary":
    "Text UML for sequences, classes, states, C4, and more. Code2Graph renders it offline with @plantuml/core and the Smetana layout engine. C4 and ArchiMate diagrams use the matching PlantUML standard libraries.",
  "site.formats.mermaid.purpose": "Lightweight diagrams for GitHub, Notion, Obsidian, and Jira",
  "site.formats.mermaid.features": "Live preview, Wizard generation, export",
  "site.formats.mermaid.summary":
    "A compact diagram language for Markdown, GitHub, and notes. The editor renders Mermaid in the browser; the online mode can also use mermaid.ink.",
  "site.formats.graphml.purpose": "Topology graphs for yEd, Draw.io, and visualization systems",
  "site.formats.graphml.features": "Import, visualization, samples, conversion to code",
  "site.formats.graphml.summary":
    "An XML graph format used by yEd and other tools. Code2Graph reads GraphML and lays the graph out with dagre.",
  "site.formats.wiremark.purpose": "Hand-drawn UI wireframes inside markdown",
  "site.formats.wiremark.features": "Editing, live preview, sample screens",
  "site.formats.wiremark.summary":
    "Text wireframes that look like a sketch. Preview in the app is drawn by @wiremark/core.",
  "site.formats.d2.purpose": "Modern diagrams: architecture, sequence, classes, and SQL",
  "site.formats.d2.features": "Editing, offline preview, samples for the selected language",
  "site.formats.d2.summary":
    "A modern diagram language for architecture, sequences, classes, and SQL. The offline preview is compiled by @d2lang/d2.",
  "site.formats.structurizr.purpose": "C4 architecture as code: context, containers, components, deployment",
  "site.formats.structurizr.features": "Editing, offline C4 preview, samples for the selected language",
  "site.formats.structurizr.summary":
    "C4 architecture as code: landscape, context, containers, components, and deployment. The editor keeps the Structurizr DSL and draws views with PlantUML C4.",

  "site.audience.title": "Speeds up the whole engineering team",
  "site.audience.architect.title": "🏛 Software architects",
  "site.audience.architect.item1": "Quickly sketch C4 models and conceptual diagrams with AI.",
  "site.audience.architect.item2": "Bring all company documentation to a single standard.",
  "site.audience.dev.title": "👨‍💻 Developers and team leads",
  "site.audience.dev.item1": "Create sequence diagrams while designing tasks.",
  "site.audience.dev.item2": "Treat diagrams as code, store them in Git, and edit offline.",
  "site.audience.writer.title": "📝 Technical writers and business analysts",
  "site.audience.writer.item1": "Use the step-by-step Wizard to describe business processes.",
  "site.audience.writer.item2":
    "Easily convert diagrams for different platforms (Notion/Confluence).",

  "site.gettingStarted.title": "Start in 10 seconds — no complex setup",
  "site.gettingStarted.browser.title": "Option A: In the browser",
  "site.gettingStarted.browser.text":
    "Just open Code2Graph.ru and start creating or converting diagrams right away.",
  "site.gettingStarted.pwa.title": "Option B: As a PWA app",
  "site.gettingStarted.pwa.text":
    "Click Install app in the browser address bar or on the landing page. Code2Graph will appear on your desktop or phone home screen.",

  "site.faq.title": "Frequently asked questions",
  "site.faq.q1": "What is a PWA and how does offline mode work?",
  "site.faq.a1":
    "A Progressive Web App lets you use the website like a regular program on your device. After the first load, the app is cached locally so you can convert, edit, and view diagrams without internet.",
  "site.faq.q2": "Does AI generation work offline?",
  "site.faq.a2":
    "Manual editing, format conversion, the step-by-step Wizard, and storage work offline. AI requests require a network connection.",
  "site.faq.q3": "Can I convert PlantUML diagrams to Mermaid without data loss?",
  "site.faq.a3":
    "Yes. Our built-in converter translates syntax and nodes to preserve the logic of the original diagram.",
  "site.faq.q4": "Is it safe to store diagrams in Code2Graph?",
  "site.faq.a4":
    "Absolutely. Diagrams are saved locally in your browser / PWA app, and with an account they are stored in your private cloud library.",

  "site.finalCta.title": "Your Swiss Army knife for Diagrams-as-Code",
  "site.finalCta.text":
    "Generate with AI, edit, convert, and store PlantUML, Mermaid, and GraphML diagrams in one place. Available right now on any device.",
  "site.finalCta.primary": "Open Code2Graph",
  "site.finalCta.secondary": "📲 Install PWA",

  "site.featureOffline": "Works offline and via file://",
  "site.featureFormats": "PlantUML · Mermaid · GraphML",
  "site.featureAi": "AI diagram generation and editing",
  "site.featureLibrary": "Cloud diagram library",
  "site.featureLlmLocal": "BYOK LLM keys stay in your browser",
  "site.loginTitle": "Sign in",
  "site.loginSubtitle": "Personal account and cloud library",
  "site.registerTitle": "Sign up",
  "site.registerSubtitle": "Create an account on the Code2Graph server",
  "site.accountTitle": "Account",
  "site.staticModeTitle": "Local edition",
  "site.staticModeText":
    "This build runs without a server or database: diagrams stay in your browser. Sign-in and the cloud library are available on the server edition.",
  "site.username": "Username",
  "site.password": "Password",
  "site.passwordConfirm": "Confirm password",
  "site.rememberMe": "Remember me",
  "site.loginSubmit": "Sign in",
  "site.registerSubmit": "Create account",
  "site.logout": "Sign out",
  "site.openEditor": "Open editor",
  "site.backHome": "Back to home",
  "site.mcp.title": "MCP for agents",
  "site.mcp.handlesEyebrow": "Output handles",
  "site.mcp.handlesTitle": "One picture, three handles",
  "site.mcp.handlesLead": "The agent sets size, detail and audience. Nothing is cropped: size becomes render hints, detail reports the ceiling, audience changes the wording of labels.",
  "site.mcp.handlesSize": "Size",
  "site.mcp.handlesDetail": "Detail",
  "site.mcp.handlesAudience": "Audience",
  "site.mcp.handlesSizeDoc": "Doc inline",
  "site.mcp.handlesSizeSlide": "Slide 16:9",
  "site.mcp.handlesSizeSocial": "Social card",
  "site.mcp.handlesSizePrint": "Print A4",
  "site.mcp.handlesDetailFaithful": "Faithful",
  "site.mcp.handlesDetailBalanced": "Balanced",
  "site.mcp.handlesDetailSimplified": "Simplified",
  "site.mcp.handlesAudienceEngineer": "Engineer",
  "site.mcp.handlesAudienceMixed": "Mixed",
  "site.mcp.handlesAudienceExecutive": "Executive",
  "site.mcp.handlesFrame": "Frame",
  "site.mcp.handlesLabels": "Labels",
  "site.mcp.handlesSpacing": "Spacing",
  "site.mcp.handlesCeiling": "Ceiling",
  "site.mcp.handlesSampleCounts": "The sample has 15 nodes and 22 connections",
  "site.mcp.handlesWithin": "within the ceiling",
  "site.mcp.handlesOver": "over the ceiling, first to go:",
  "site.mcp.handlesSource": "What the agent gets",
  "site.mcp.handlesNotWired": "This format has no size knobs: the source keeps its own typography and the caller gets a warning.",
  "site.mcp.connected": "Connected",
  "site.mcp.disconnected": "Not connected",
  "site.mcp.lead":
    "An agent describes a diagram in words. Code2Graph picks the language and returns source and an image for PlantUML, Mermaid, GraphML, WireMark, D2, or Structurizr.",
  "site.mcp.pointPlan": "plan_diagram chooses the language and diagram type.",
  "site.mcp.pointGenerate": "generate_diagram returns the diagram source and an image.",
  "site.mcp.exampleCaption":
    "A generate_diagram result is source the editor can open, plus a rendered image of the diagram.",
  "site.mcp.exampleSource": "Source",
  "site.mcp.exampleImage": "Image",
  "site.mcp.pointLanguages": "The same six languages as the editor and the wizard.",
  "site.mcp.openPage": "How to connect MCP",
  "site.mcp.pageTitle": "Code2Graph MCP",
  "site.mcp.skillLink": "Agent skill file (EN): /agent-skill.md",
  "site.mcp.howTitle": "How agents use it",
  "site.mcp.step1": "The agent fetches a ready-made prompt for its request from GET /prompts.",
  "site.mcp.step2": "Using that prompt, the agent generates the diagram source code.",
  "site.mcp.step3": "The code is rendered via GET /render/{lang}/{source}.{ext} - no LLM at render time.",
  "site.mcp.apiPromptsIndex": "language catalog",
  "site.mcp.apiPromptsResolve": "pick a guide page by request and get the prompt",
  "site.mcp.apiRender": "render source to SVG or PNG",
  "site.mcp.summary":
    "Agents build diagrams in three steps: fetch a prompt, generate the code, render an image. The /prompts API serves guide pages; /render turns code into SVG or PNG.",
  "site.mcp.toolsTitle": "Tools",
  "site.mcp.toolList": "languages on the site and the diagram types each one accepts.",
  "site.mcp.toolPlan": "language and type for a sentence, without source.",
  "site.mcp.toolGenerate":
    "diagram source and an image. With CODE2GRAPH_API_URL the source comes from the server; otherwise the same scaffold is built locally. The picture is a separate block: Kroki draws PlantUML, D2, and Structurizr, mermaid.ink draws Mermaid, and GraphML and WireMark are drawn locally.",
  "site.mcp.connectTitle": "Connect in Cursor",
  "site.mcp.connectText":
    "Run the script from a checkout of this repository. Replace the path with your checkout. Leave the URL empty to generate locally, or point it at the server edition.",
  "site.mcp.source": "MCP package in the repository",
  "site.mcp.apiTitle": "Server API",
  "site.mcp.apiText":
    "The server edition exposes these routes. If AGENT_API_TOKEN is set, send Authorization: Bearer with the same value as CODE2GRAPH_API_TOKEN.",
  "site.mcp.apiFormats": "languages and types",
  "site.mcp.apiPlan": "choose a language",
  "site.mcp.apiScaffold": "language, type, and source",
  "site.mcp.staticNote":
    "GitHub Pages is a static editor and does not serve /api/agent. The API runs on the server edition, for example www.code2graph.ru.",
  "site.mcp.catalogTitle": "Capability catalog",
  "site.mcp.catalogText":
    "The capability catalog is /llm/ on this same host. The local MCP process reads those same pages from disk and does not call another server for syntax. The answer is diagram source for the editor, without an image and without an external renderer.",
  "site.mcp.toolCapabilities":
    "one index page of languages, or of one language when language is set. Card bodies are not included.",
  "site.mcp.toolSyntax":
    "one syntax page chosen by keywords or by a path from a previous link. Linked pages are not merged in.",
  "site.noAccount": "No account?",
  "site.hasAccount": "Already have an account?",
  "site.role": "Role",
  "site.loginError": "Invalid username or password",
  "site.registerError": "Registration failed",
  "site.registerDisabled": "Registration is disabled by the administrator",
  "site.registerStatusError":
    "Could not check server status. Verify your connection and try again.",
  "site.registerMismatch": "Passwords do not match",
  "site.registerRequired": "Fill in all fields",
  "site.welcomeUser": "Signed in as {username}",
  "site.versionHint": "Site version — compare after an update or page reload",
  "site.footer.links": "Project links",
  "site.license.title": "License",
  "site.license.summary":
    "Source-available under the Prosperity Public License 3.0.0. Free for non-commercial use.",
  "site.license.commercial":
    "Commercial use is free during a 30-day trial; a paid license is required afterwards.",
  "site.license.read": "Read license",
  "site.license.commercialLink": "Commercial license",
  "site.landing.showcaseTitle": "See it, click it, edit it",
  "site.landing.showcaseHint": "Every picture below opens in the editor",
  "site.landing.tryScenario": "Try this scenario",
  "site.landing.openInEditor": "Open in editor",
  "site.landing.allFormats": "6 languages — one editor",
  "site.landing.privacyTitle": "Private by design",
  "site.landing.privacyLocal": "Diagrams render in your browser",
  "site.landing.privacyKey": "Your AI key stays in your browser",
  "site.landing.privacyCloud": "Cloud library only if you sign in; AI uses your provider's network",
  "site.landing.platformTitle": "Everywhere you work",
  "site.landing.platformDevices": "Windows · macOS · Linux · iOS · Android",
  "site.landing.platformSame": "Browser or installed app — the same editor",
  "site.landing.platformOffline": "Works offline after the first load",
  "site.landing.heroAlt": "Typing diagram code and seeing the diagram build live",
  "site.landing.converterAlt": "Converting PlantUML to Mermaid in one click, the diagram stays the same",
  "site.landing.mcpAlt": "Asking an AI agent in Cursor and getting a finished diagram",
  "site.landing.audience.developers": "Developers",
  "site.landing.audience.analysts": "Analysts",
  "site.landing.audience.managers": "Managers",
  "site.landing.audience.students": "Students",
  "site.landing.audience.vibecoders": "Vibe coders",
  "site.landing.usp.developers": "Sequence and C4 during review — diagram as code, in Git and in the PR diff",
  "site.landing.usp.analysts": "A process without syntax: the Wizard asks, the diagram is ready",
  "site.landing.usp.managers": "Plan and status in one picture: Gantt and charts into a deck in one click",
  "site.landing.usp.students": "A diagram for your coursework in a minute: templates, hints, no install",
  "site.landing.usp.vibecoders": "The agent draws, you edit: MCP gives Cursor source and a picture",
} as const satisfies LocaleMessages;
