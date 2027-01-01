# Artwork for THE TAKOYAKI

[Back to the game guide](../README.md)

The game uses a fixed kitchen backdrop and two textures for the takoyaki. The crust texture gives the 3D shells their color and surface detail. The center texture appears when you split a ball open.

| Kitchen counter | Golden crust | Soft center |
| :---: | :---: | :---: |
| [![The counter, ingredient bins, and cooking tools](../public/kitchen.webp)](../public/kitchen.webp) | [![Browning and tiny pores on the cooked shell](../public/crust.webp)](../public/crust.webp) | [![The soft batter inside a cooked ball](../public/center.webp)](../public/center.webp) |

## Gameplay thumbnails

The nine [screenshots](screenshots/) in the game guide come from the [widescreen gameplay video](../videos/THE-TAKOYAKI-16x9.mp4). Each JPEG is 960 × 540 pixels. The game does not load these files.

## Logo and icons

The [wordmark](../public/wordmark.svg) uses outlined letters. The [octopus mascot](../public/octopus.svg) appears on the title screen and home screen icons. The [favicon](../public/favicon.svg) simplifies the headband and face so they remain legible at tab size.

[The artwork script](../scripts/brand.mjs) renders the PNG and ICO files from these two octopus designs. It also uses the game's griddle, takoyaki, and paired picks to render the [share image](../public/og-image.jpg). Run `npm run art:brand` with the development server running to regenerate them.

## Typography

Dialog headings use Yuji Syuku by The Yuji Project Authors. [The bundled font](../public/dialog.woff2) contains the Japanese glyphs needed by the game, drawn from the Fontsource 6.0.1 release. See the [SIL Open Font License 1.1](../public/Yuji-LICENSE.txt).

## Original image prompts

The three images were generated with `image_gen` and converted to WebP. The original prompts follow.

### Kitchen counter

[`public/kitchen.webp`](../public/kitchen.webp)

Use case: photorealistic-natural. Asset type: WIDESCREEN 16:9 landscape 2048x1152 clean background plate for a high-end Japanese takoyaki cooking simulation game. A first person chef eye view of an authentic, well-lit, warm, intimate Osaka takoyaki specialist shop's stainless steel worktop. Look steeply DOWN from standing position at about 57 degrees below horizontal, dead center, with no horizon. The empty space in this photo is CRITICAL: a HUGE perfectly uninterrupted clean empty open brushed dark silvery gray stainless steel counter in the entire middle and bottom, subtle natural fine horizontal scratches, quiet dark mirror reflections of the warm lights. We will insert the cooking appliance digitally in this space. No appliances, no griddle, no food or props in this zone from 15% to 85% width and below the top 24% of the frame.
Along the VERY TOP EDGE, four open shiny small rectangular professional stainless steel ingredient bins in one tight horizontal row across the rear center third-to-two-thirds width of the frame, partly cropped by the top of the image, ordered from left to right: juicy chopped boiled purple-white octopus with suckers, golden crispy tempura crumbs (tenkasu), lots of vibrant finely sliced green scallion rings, finely shredded scarlet pickled ginger. They should look richly textured, recognizable, appetizing, real. To the FAR LEFT EDGE, half cut off by the edge, a large shiny stainless pouring pitcher with spout of ivory batter, a little brass pot holding a Japanese cotton oil brush. At far right edge, cropped by right border of frame, a STACK of empty authentic small Japanese light blonde thin bamboo boat trays in a vertical orientation and next to it two long thin steel takoyaki picks with dark wooden handles neatly resting on folded white towel with one red stripe. Utensils only at edges, a little of them goes out of frame. Very bottom foreground edge of the frame shows a narrow strip of warm rich dark wood along the counter. Small hints of wood in corners, cinematic warm amber shop lighting from upper left with softbox white-gold highlights, soft shadows, deep dark tones, fine film details, lively professional food photography. Everything carefully arranged for service but natural and real. Center empty. No text or lettering or labels, no graphics, no hands, no UI, no people. No grill or takoyaki balls.

### Golden crust

[`public/crust.webp`](../public/crust.webp)

Use case: photorealistic-natural. Asset type: square seamless high-resolution 3D game diffuse ALBEDO TEXTURE. Extreme food macro, parallel ORTHOGRAPHIC closeup of a tiny section of the outside golden cooked crust of Japanese Osaka street takoyaki grilled in an iron mold. Square texture fills the entire frame edge-to-edge, no silhouette, no shape of ball, no background, only FLAT MATERIAL SCAN from directly above for UV mapping onto a 3D model. Camera sees a 7cm square area of crisp mottled savory fried batter, thin smooth cooked skin with a few delicate tiny open pinhole bubbles, a few tiny inclusions of fine dark green scallion and one or two tiny pickled ginger slivers baked inside. Delicious golden yellow honey patches with some deeper caramel brown toasted areas in a fine organic mottled lace pattern. Natural nonuniform Maillard browning, warm, light ochre, amber, pale yellow. No burnt black, NO sauce or toppings, no seasoning flakes. Flat uniform illumination across surface, no cast shadow, no vignette, no specular reflections, diffuse texture of the actual cooked takoyaki material, photo real. Not a loaf of bread, not fluffy, not crumb, not porous inside, it is the outside skin. Square.

### Soft center

[`public/center.webp`](../public/center.webp)

Use case: photorealistic-natural. Asset type: square seamless texture for use as a UV albedo material map in a 3D cooking game. Photoreal extreme closeup, photographed from directly above, flat, uniform lighting. ONLY the very moist, creamy, slightly lumpy hot custardy inner batter of a soft just-cooked freshly torn open takoyaki, extending to all four edges. No crust, no octopus or any toppings, no green onions. The image is a full frame SQUARE swatch covering a real life 5cm square surface of softly set dashi-flavored flour-and-egg batter, custard pale golden ivory, small shiny translucent areas around the edges of extremely soft little irregular curds and tiny air holes, natural texture and warm delicate shadows, succulent. Mostly pale warm cream. Even brightness everywhere. No spoon or dishes, no text, no border, no isolated subject, no sauces.
