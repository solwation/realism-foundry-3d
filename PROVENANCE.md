# Provenance

The maintainer authorized MIT redistribution of selected project-authored
components on 2026-12-29, and on 2026-12-30 directed that the people of Lunden and
UntappdBolaget be merged into one shared generator here. These grants concern only the selected contributions.
The original projects retain their own terms.

| Component | Origin and changes |
| --- | --- |
| waterfront.js, quay.js, ferry.glb and harbour.glb | Issues 47 and 105. The filtered GLSL elevations in #105 also use the project-authored yacht and ferry routines from UntappdBolaget 16cfeb3f5 bar/boats.ts. Selected project-authored contributions from UntappdBolaget 3739f920f, bar/boats.ts (side profiles, lanterns and swell), waterfront.ts (quay painter), window-frame.ts and window-view.ts (projection scale and lighting), quay-life.ts (paving and distant figures). Foundry adds hull sections, beam estimates, stays, rails and a time controller. Lunden 88cf3de2a has no corresponding harbour model. The selection above excludes application code for weather, location, window framing, room reflections and schedules. |
| belongings.js and belongings.glb | Issue 39. Selected project-authored patterns, folds, fittings and tableware from UntappdBolaget 3739f920f, bar/belongings.ts, umbrella.ts and bartender-geometry.ts. Lunden 88cf3de2a contributed the rounded display from src/avatarphone.js, three-lens option and napkin colours from src/config.js. The hanging wardrobe coats and wire fruit basket serve different uses. The grant above covers these contributions only. No app, owner, hand, screen content or third-party assets. |
| dial.ts | UntappdBolaget wall-clock.ts, revision 1bc2b07b2. Separated drawing and geometry from the application clock, audio and camera. |
| Wall clocks, objects.js and clock-detail.js | Issue 130. The recessed face, edge shading and tapered hand proportions follow Lunden src/wallclock.js and src/config.js at 66455cedb. Turned brass trim and centre detail reference UntappdBolaget bar/wall-clock.ts at 0d0c885de. Foundry adds the domed cover, stepped case, bevelled hands and spindle. Dimensions are visual estimates. No application time source, assets or images. |
| glass.ts | UntappdBolaget glass-profile.ts, 19dbed128. Local ID union and standalone profiles. |
| Irish glass and handle.ts | New Foundry work for issue 24. The footed glass has proportions estimated from general knowledge of glasses for hot drinks. No product was measured or copied. The handle joint was moved out of mug.js, unchanged. |
| Tulip, beer mug, wine glasses, flute, coupe, tumbler, highball and nosing glass | Proportions from UntappdBolaget guest-glass.ts at 764d67ef, for issue 32. The curves, edges, base, foot, flat sides and handle joint are new. Lunden's wine glass, champagne flute and tumbler (furniture.js at 2bfa26aa) were compared and add no other kind of glass. |
| Shot glass | New Foundry work for issue 32, estimated from general knowledge. No product was measured or copied. |
| finishes.ts | UntappdBolaget surfaces.ts, 62752cee7. Procedural grain, brushed metal and fabric only. |
| human.ts | UntappdBolaget people-build.ts, c768d6011. Project-written math and file readers. Issue 87 shares the offline build from tools/human-data.js with the optional detail weights used by UntappdBolaget scripts/build-people.ts at c8f180693. No MakeHuman software, data, host profiles or generated faces. |
| Shaker and jigger | Project-authored turning profiles from UntappdBolaget mixing-tools.ts and bar-tools.ts at 6f04a3564. Excludes product labels, scene and character logic. |
| bottle.js and bottle.glb | Issue 30. Generic silhouettes, loft, closures and fill estimate from UntappdBolaget spirits.ts, package-pour.ts and bar-tools.ts at 2a03f497e. The split foil and stopper follow bottle-opening.ts. The glass and liquid use exportable materials in place of the bar lighting in spirit-look.ts. Sloping shoulders, punt and inset liquid from Lunden src/bottles.js at cc05ed8cd. The cavity, meniscus, pierced lid and hinged score are new. No maker-specific shapes, products, photographs or printed designs. |
| Shelf detail, separate closures and shelf-bottle.glb | Issue 63. UntappdBolaget spirits.ts at 2a03f497e supplied the cork pushed back into an opened bottle, the idea of leaving out rings that barely shape the outline and one glass surface that carries the drink. The faceted shell, square corners, label edges, fit rules and glass blending are new Foundry work on the existing profiles. |
| glaze.js | Issue 112. Original Foundry colour and roughness profiles and surface waviness on the existing cups, saucers, snack bowls and stein. Estimated from everyday glazed ware, with no imported textures or scans. |
| Coffee mug, creamware and celadon | New Foundry work for issue 8. Geometry written from the listed illustrative dimensions. No imported models, scenes, graphics or scans. |
| Round bowl of the mug | New Foundry work for issue 15. An ellipse on a foot ring, with proportions estimated from general knowledge of cappuccino cups. No product was measured or copied. |
| saucer.js and saucer.glb | New Foundry work for issue 16. A turned profile with proportions estimated from general knowledge of coffee saucers. No product was measured or copied. |
| spoon.js and spoon.glb | New Foundry work for issue 25. Proportions estimated from general knowledge of teaspoons. No product was measured or copied. |
| Bar tools and mat, issue 31 | UntappdBolaget at 2a03f497e. mixing-tools.ts supplied dimensions for mixing.glb and dash.glb, the strainer profile and the twisted shaft and knob of bar-spoon.glb. Lunden src/kitchenstuff.js at e12312f00 supplied the idea of tapering the dished bowl to half thickness at the lip. The bar style shares the existing spoon body. bottle.js adds an open brass insert and uses the existing glass and liquid. |
| bar-tools.js, rubber-mat.js and tool-mat.glb | Same bar revision. bar-tools.ts supplied the pan and grip of scoop.glb and the handle and worm of corkscrew.glb. coaster.ts supplied the disc, UVs and damp paper response in coaster.glb. props.ts supplied the ribs, tool-mat.ts the arrangement. Shaker and jigger profiles match the existing recipes. New work includes the holes and spring of strainer.glb, the hinged wings, the scoop wall thickness and an original rosette. Issue 131 adds procedural ink coverage, cut paper plies and estimated fibre relief, moisture spread and gloss. No emblem, branding, hands or drink logic. |
| storage.js, fridge.glb and glass-shelf.glb | Issue 34. UntappdBolaget at 2a03f497e supplied the cabinet, door, lighting and spacings (fridge.ts, room.ts, bartender-cabinet.ts and glass-shelf.ts). Lunden at e12312f00 supplied the rounded pull, hollow shell, liner, gasket and glass shelves (fridge.js), thinner plank and underlight (clubhouseshelves.js). Foundry added louvres, shelf runners and adjustable tiers. Issue 74 pairs the same pull and mounts across the seam, as on Lunden’s adjacent fridge and freezer. Issue 114 revisits the 6 mm glass and lit enamel in Lunden’s fridge.js at 66455cedb and the shelf footprint and bottle seats in UntappdBolaget’s room.ts and fridge.ts at 0d0c885de. Foundry adds the polished edges, open frame, 12 mm shelf plate, pane seals and shaded rear light channels. No stock, labels, restocking or reach logic. |
| lamp.js and lamp.glb | Issue 37. UntappdBolaget at 2a03f497e supplied the opal arc, rod and fittings (ceiling.ts), lantern cages, counter lamp profiles and fold brightness, votive flame and candle anchor (room.ts). The key in lighting.ts remains in the bar. Lunden at e12312f00 supplied the separate ceiling plate and hanging section (lights.js), wall plate, joint and opal material (furniture.js), wall dimensions and electric lamp ranges (config.js). The emission maps, closed bases and tapered flame are new. No environment, shader patches or scene lights. |
| taps.js, tap-signs.js and taps.glb | Issue 75 added a band-mounted rail, vertical linked suspension and eyelets using estimated dimensions and no new external inputs. Issue 29. UntappdBolaget at 2a03f497e supplied the tower, pulls and plaques (taps.ts), spacing (tap-layout.ts), outlets (tap-outlet.ts), card fan (tap-tags.ts), enamel castings (tap-charms.ts) and tray with rinsers (props.ts). Added linked chains, open lips, closed elbows and original stroke lettering. No label art, fonts, beer data or host motion. |
| drink.js, drink-look.js, drink-motion.js and the saved drinks | Issue 33. Ice, garnish and the surface that follows the wall from UntappdBolaget guest-drink.ts at 06fc7769 and guest-beer.ts at 83771424, the motion from slosh.ts at 8909a631, foam that sinks and dew from glass-aging.ts at 6fa62e50, rising bubbles from glass.ts at dac88d2b and the uneven head from serving.ts at 6c7dc268. The beans are the shared bean of issue 82. The light through the drink and its ice, foam bubbles, lacing, crema, patterns in milk and cream are new. Lunden's drinks (drinks.js, beer.js and cups.js at 2bfa26aa) were compared and add nothing more. No photographs, brands or named drinks. |
| Saved drinks, issue 115 | Compared Lunden src/drinks.js and beer.js at f840a403 with UntappdBolaget guest-drink.ts and guest-beer.ts at 0d0c885de. The export uses the Foundry cavity, rounded ice, light absorption and frost pattern of issue 33. The static light paths, glTF volumes, shared frost core and submerged bubble geometry are new. No external images. |
| espresso-actions.js | Issue 92. New Foundry work on the shared machine, cup and drink. The streams follow free fall and an estimated 1.2 ml a second from each outlet. Times, colours and waver are estimates from general knowledge of espresso. No footage, brand or host code. |
| espresso.js, espresso.glb, grinder.glb, jug.glb and bean.glb | Written for UntappdBolaget (coffee-machine.ts at 2a03f497), moved here and refined for issue 23. The stepped crest and brass bars are general Art Deco motifs. No maker's machine was measured or copied, and it has no lettering or marks. The bean's shape is general, not from a scan or a photograph. |
| furniture.js, cushions.js, wear.js, stool.glb, banquette.glb and lounge-table.glb | Issue 36. UntappdBolaget at 2a03f497e supplied the stool, pressure profile and seat grid, channelled back, spun foot and table edge (stools.ts, cushions.ts, room.ts and table-stand.ts). Lunden at e12312f00 supplied the rounded stool shoulder, closed cushion skirt and welt, table bevel and support conventions (furniture.js and clubhousefurnishings.js). Foundry added nailheads, recessed buttons, local contact data and adjustable dimensions. Issue 77 fitted the cushion skirt to the plinth and raised rear board. The signs of use on the stool (issue 78) are original patterns, not taken from photos. Procedural finishes only. No occupants, layout, photos or product models. |
| Bedding fabrics in bedding.js | Issue 100. Original procedural pine check, indigo stripe, marigold and contrast binding. Uses the existing loft bed shells, twill, checked peach cover and mist linen from issue 80. As in Lunden bedding.js at 88cf3de2a, prints use physical distances on the cut. Foundry compensates for the pillow seam sampling and keeps the same coordinates on the rumpled quilt. No external patterns or textures. |
| loft-bed.js, loft-parts.js, loft-desk.js, bedding.js and both loft-bed GLBs | Issue 80. The [CDON listing](https://cdon.se/produkt/loftsang-90x200-cm-med-skrivbord-hyllor-4-lador-usb-type-c-led-stege-svart-ab2848a7768751c8/) and [drawing](https://cdn.cdon.com/media-dynamic/images/product/cloud/store/BedBedFrameAccessories/000/212/219/770/212219770-376319005-11450-3-xtra.jpg?cache=134190932682527415&imWidth=600) supplied reference dimensions and layout. Lunden at 2dcce37f3 supplied the open guard and ladder, rounded mattress, pinched pillow, turned duvet, berth selection, curved monitor, compact PC and tilted laptop (furniture.js, bedding.js, bedcare.js, computerfurniture.js, laptop.js). UntappdBolaget had no equivalent. Foundry shares its table lamp and timber grain, and adds original frame, storage, fittings, textiles, desk accessories, screen landscape, placement data and reversible duvet geometry. No product images, brands, host artwork, interactions or room data. |
| oktoberfest.js and stein.glb | Issue 45 selects the project-authored hop bines, folded cloth, gingerbread and stoneware from UntappdBolaget oktoberfest-decor.ts at 3739f920f. Checked Lunden 6ef3c88 and 88cf3de2a for matching decorations. The gingerbread heart uses the shared snacks generator. Shared decor batches, custom paths, hollow stein and lid pivot added here. Issue 108 uses the pleated ends, stem dimensions and mounting fixtures from [Beer Butler’s Oktoberfest decoration at 16cfeb3](https://github.com/solwation/untappdbolaget/blob/16cfeb3f5ad13d31e0f8db1290cf4fcdc9194e31/src/components/beer-butler/bar/oktoberfest-decor.ts). Lunden 66455cedb has no matching decoration. Calendar and room layout remain in the bar. |
| new-year.js, neon.js, fireworks.js, firework-sky.js and balloons.glb | Issue 46 selects the project-authored New Year decorations under the MIT authorization above. UntappdBolaget 3739f920f supplied the balloon profile, spacing solver, ribbon fans, confetti and streamers from season-decor.ts, bevelled plates, glass paths, glow falloff and shimmer from new-year-letters.ts, and burst kinds, colours and drag from fireworks.ts. Lunden 88cf3de2a src/fireworks.js supplied the climbing arc, three-dimensional spark distribution and twinkle. Lunden newyear.js covers countdown and drinks. Kvarteret Lunden 6ef3c88d9 has a hot-air balloon, no matching decorations. Foundry reused decor.js and chalk-hand.js, added knot clearance, adjustable text, mesh trails and seeking. No host calendar, toast, sound, private assets or app code. Issue 106 lets a host mount the parts and adds firework-sky.js, whose shader, light and smoke come from UntappdBolaget’s fireworks.ts at 3cff504d9. |
| Seasonal greenery and dill.js | Issue 124. Foundry procedural leaf skins, petal and feather profiles, hop shading and moss. The existing snack dill crown from issue 40 now serves both recipes. No new external inputs. |
| summer.js, decor.js and maypole.glb | Issue 44 selects project-authored parts of UntappdBolaget season-decor.ts and summer-occasions.ts at 3739f920f under the maintainer's MIT authorization above. The host retains its own licence. Adapted the egg profile, feathers, twig forks, potted flowers, flower ring, maypole, both ribbed lanterns, dill, pleated paper and waving flags. Shared ribbon sections, batching and support checks with winter. Foundry added attachment pivots, flag UVs and local wear using finishes.ts. Lunden shelterwinter.js at 88cf3de2a and Kvarteret Lunden at 6ef3c88d9 have winter greenery, no equivalent spring ornaments or paper strands. No host dates, placements, images or external flag texture. |
| winter.js, winter-tree.js and wreath.glb | Issue 43. UntappdBolaget season-decor.ts at d62cb305e supplied the needle sprays, whorls, folded star, garland, cones, ribbon, ornaments, two candlesticks and slow light fades. Lunden xmastree.js and config.js at c3b0cf8fa supplied serrated tiers, soft normals, the felt skirt, wrapped parcels, golden swags and travelling light wave. Added fluted caps, joined glitter facets and adjustable supports. Flames shared with lamp.js. No host calendar, room layout, halo textures or lighting setup. |
| Winter composition and room check | Issue 86 exposes the same winter parts with an option for fewer, wider needles. The test layout uses counts, arch radius and placements from UntappdBolaget season-decor.ts and the 72,000-triangle limit from season-decor.test.ts at c8f180693. Compared Lunden xmastree.js at 66455ced for the instanced lights and layered crown. New placement and batching code. No room scene or light controller imported. |
| gramophone.js, gramophone.glb, mahogany and gilt | Issue 27. Proportions, the horn's flare and flutes, the crank, the marks on the platter and the lifting arm from UntappdBolaget gramophone.ts and record-label.ts at e44f21208. The mouldings, column, sound box, wood grain and label are new Foundry work. Left out: the bar's ten track pictures, its seasonal ornaments and its playback. The label shows an invented star and no text. |
| bell.js and bell.glb | Issue 35. Size, outline, colours, button and its travel from UntappdBolaget reception-bell.ts at 6525fa55. The smooth outline, sheet thickness, rolled lip, post, stepped collar, felt and light version are new Foundry work. Left out: the bar's contact shadow, places on the counter, timing, sound and ring count. Lunden at 2bfa26aa has no bell. |
| chalkboard.js, chalk-hand.js and chalkboard.glb | Issue 42. The hand's letters and marks from UntappdBolaget chalk-hand.ts at 9c1d019e, with a new comma, semicolon and percent sign. Painted border, green ground, plinth and gilt edge from chalkboard.ts at 819e21a6 and props.ts at bfae0836. Worn slate, uneven chalk and easel from its earlier board at 9c1d019e. The mitred mouldings, wood grain, hinge, stick of chalk, hook with a cord, line fitting and light version are new Foundry work. Left out: the bar's words, its drink list and the board's place on the counter. Lunden at 2bfa26aa has no chalkboard. |
| Fried crisps and crisps.glb | Issue 127. New Foundry procedural curls, fried edges, salt crystals and periodic blister and oil maps. Uses the bowl and placement system from issue 40. No new external inputs. |
| snacks.js, snack-shapes.js, surface.js, crisps.glb, pretzels.glb and crayfish.glb | Issue 40. From UntappdBolaget: bowls, crisps and nuts (belongings.ts at 9418323b), pretzels, their stand and the gingerbread heart (oktoberfest-decor.ts at 10291228), saffron buns and the large bowl (season-decor.ts at 1bc2b07b), crayfish and dill (summer-occasions.ts at 326ea128). They gave the dishes, sizes, numbers, colours and arrangement. The shapes of the pieces, the four kinds of nuts, the piling without overlaps, the twisted pretzel arms and pegs, the ribbon's loop, small icing letters, legs, plates and tail fan, and taking pieces are new Foundry work. Drawn from general knowledge, with no scans or photographs. Left out: when they are served, the hands and the eating. Lunden at 2bfa26aa has none of them. |
| palm.js and palm.glb | Issue 38. The kentia with its arching stalks, folded leaflets, dry tips, young spears, colours, room beside a wall and draught from UntappdBolaget palms.ts at 97b41dbc, and its tapered planter with a rolled rim from room.ts at 9418323b. The ringed stem follows the areca palm in Lunden furniture.js, and the pot's foot and beads its plantpots.js, both at 2bfa26aa. The leaf scars, sheath, channelled stalks, soil with crumbs, pot with thickness and light version are new Foundry work, drawn from general knowledge. Left out: the bar's sconces, counter and shared leaf material, and Lunden's fan palm, which is another plant. |
| parquet.js and herringbone.glb | Issue 48. UntappdBolaget floor.ts at 7ea9fb1d1 supplied the herringbone, rings, knots, pores, joints, block tones, lie and worn colour. Its shader for tone and lie is now geometry and vertex colours. Lunden src/parquet.js at 4d54187d9 supplied the one-strip and three-strip boards with their stagger, the slow drift of long fibres and the white-stained colour. |
| slab.js, marble.glb and counter-top.glb | Issue 48. Counter wear, walnut figure and mitred moulding from UntappdBolaget surfaces.ts, roomTextures.ts and ceiling.ts at 7ea9fb1d1. The light speckled worktop follows Lunden src/tilesurface.js and interior.js at 4d54187d9. Neither project had marble. Its veins, the granite and the eased slab edge are new Foundry work from general knowledge. Issue 128 replaces the speckles with original procedural terrazzo and a matching polish mask. No scans, photographs or products. |
| joinery.js, counter-front.glb and ceiling.glb | Issue 48. Plinth, frame, raised panels, brass lines, hooks and scuffs from UntappdBolaget counter-front.ts, beams, coffers, mouldings and rosette from ceiling.ts at 7ea9fb1d1. Equal bays, closed ends, the top board, the edge beams and the other tones are new. No room plan, lamps or seats. |
| fine-detail.js | Issue 48. UntappdBolaget surface-detail.ts, noise.ts and shader-noise.ts at 7ea9fb1d1, as one file with a CPU version. |
| timber.js and board | New Foundry work for issue #9. Original procedural pattern and shader code, written from general knowledge of sawn timber and checked on synthetic boards only. No host code, scans, photographs or textures. |
| body-shape.js and foot-contact.js | New Foundry work for issue 7. No host code or datasets. The mannequin made for the same issue was replaced by the human below. |
| human-data.js | Derived from MakeHuman's base mesh hm08, macro and head targets, default rig and weights at makehumancommunity/makehuman a8bc2d54ff0ac92e78ff71431b1023eda42bf482, CC0 1.0 by its LICENSE.md, section C. Read as data. No MakeHuman program code, which is AGPL. |
| people.js, posing in human.ts, tools/human-data.js and the saved people | Issues 17, 19 and 20. Face proportions, colours, expressions, eyes and brows from Lunden's avatarhead.js at b77c0bdf2. Posing from UntappdBolaget people-build.ts at 895d80b. The original clothes, classic shoes and foot placement are Foundry work. Invented people only: no scans, photographs or likeness, and none of the hosts' named characters. |
| walk.js, mug-grip.js and walker.glb | Issue 17. Gait timing and arm swing informed by Lunden’s avatar.js at f840a403 and UntappdBolaget’s walking-legs.ts and walking-body.ts at ddcf9a208. Hand placement informed by guest-glass.ts at the same revision. New clip, sole contact and finger fit for the shared rig and coffee mug. Invented figure, no photographs or motion capture. |
| human-actions.js, body-contact.js and running in walk.js | Issue 91. Breathing and cadence informed by Lunden’s avatarchest.js, avatarmotion.js and config.js at f840a403. Foot roll and seated support informed by UntappdBolaget’s walking-legs.ts and seated-pose.ts at 3cff504d9. Original timing and joint motion on the existing shared rig, using the same weighted surfaces and seated pose as the static recipe. No motion capture or personal data. |
| grip.js | Issue 88. Closing the finger joints one by one against the real outline, the three ways to hold and the fist round a handle are adapted from UntappdBolaget's people-grip.ts and guest-glass.ts at c8f180693. Folds, handle arms, thumb rest and fit on the posed shared rig are new. Synthetic figures only. |
| hats.js, footwear.js, patches.js and alpine.glb | Issue 41. Adapted from UntappdBolaget’s felt-hat.ts, party-hat.ts, hat-fit.ts, shoes.ts, footwear.ts and bartender-geometry.ts at 3739f920f. Lunden’s avatar.js, avatartrainers.js and avatarshoes.js at f840a4032 contributed the lining, crossed laces and curved cap seam. Fitted to the shared human and rig above. The prints are generated in code. Issue 89 exposes the same fittings in head-local coordinates, using the orientation conventions in UntappdBolaget’s guest-wardrobe.ts at c8f180693. Issue 102 adds the fit in steps, the closed hair shell and the set-back of the paper hat from the same felt-hat.ts and party-hat.ts at 3cff504d9. No host profiles, logos, textures or event rules. |
| Sports bra, briefs, chest, shoulders, arms, midriff, legs, ankles and feet | Issues 17 and 84. New cuts from the same CC0 hm08 source and rig above, built by tools/human-data.js. Compared Lunden’s avatar.js at f840a403 and UntappdBolaget’s trousers.ts at 3cff504d9 for exposed legs and cloth over skin. New fitted cuts, muscle contours and closed linings in Foundry. Chest relief and colour in people.js use the existing hm08 nipple rings. No photographs or additional source material. |
| clothes.js, shirt patterns | Issue 17. Based on Lunden's avatarpattern.js and AVATAR_PATTERN in config.js at cc05ed8cd. The alternate yarn, stripe and check spacing and two scales of marl are baked into repeating tiles for glTF. No host textures or profiles. |
| Textile finish, bindings and regenerated GLBs, issue 70 | New deterministic weave, pile, topstitching and folded edges in Foundry. Estimated widths and pitch. Extends the garment cuts, velvet, welts, pleats and accessories credited here, using the existing projects’ techniques for sheen and metre-based repeats. No new external textures, body data or references. |
| cloth.js, moving hems, sleeves and bow tails in the saved people and wreath | Issue 71. Lunden’s avatarsway.js at 2fc1a5bc informed world-space attachment sampling and outward motion. UntappdBolaget’s drape.ts at 074518824 informed gravity, twist and weighted falloff. New damped spring solver and GLB attachment data on the existing cuts. Estimated travel and damping. No new textures, body data or recordings. |
| clothes.js, tailoring and checked-shirt.glb | Issue 17. Adapted from UntappdBolaget's people-garments.ts at 3739f920f. Collar, cuffs and rolled sleeves fit the shared shirt and arms. The button plackets and sewing details are new. No guest, scene or brand data. |
| Facial hair colours | Issue 69. New Foundry work on the shared people.js strand and skin shading. Synthetic faces only. |
| A woman's and a man's face | Issue 118. The stored hm08 shapes differ between the sexes mostly in size and in the length of the face. people.js adds the brow, forehead, jaw, chin, cheeks, nose, lips, neck and finer brows by figure. New Foundry work from general anatomical knowledge on the same vertices. No new data, scans, photographs or likeness. Skin colour takes no part. |
| hair.js | Issue 19. The cuts and the way locks are combed from UntappdBolaget guest-hairstyles.ts and regular-face.ts, and the edges of the beard from facial-hair.ts, at 973e9925a. The hanging hair, single strands, strand texture and skull map are new. |
| Hairline, coils, loose locks and distance detail | Issue 116. Foundry geometry and baked contact shading. Compared the existing cuts and strand shading in UntappdBolaget guest-hairstyles.ts and hair.ts at 0d0c885de with Lunden avatarhairline.js, avatarshorthair.js and avatarlonghair.js at f840a403. The thinning fringe, overlapping locks and winding bun follow Lunden’s approach. Synthetic presets only. |
| skin-map.js and skin-photo.js | Issues 20 and 21. New Foundry work. The idea of a map with local contrast only comes from UntappdBolaget face-photo-map.ts at 973e9925a. No photographs. The tests draw their own. |
| skin-library.js | Issue 20. Nine MakeHuman community skins, CC0, through UntappdBolaget's bar-faces.desktop.webp at 973e9925a (SHA-256 750e343480c4190da653f00e6b6aa7f9e0e70f6303b1c71251fc2b26ecc6f80e). Fitted to the base head as 512-pixel contrast without skin tone, eyes, hair or scalp. The sources are listed below. |
| dog.js, dog-body.js, dog-rig.js, dog-coat.js, implicit.js and the saved dogs | Issue 28. The five breeds, their markings and the way they rise, wag, bark and walk come from UntappdBolaget's companion-dog.ts, dog-breeds.ts and dog-coat.ts at f6b3e832. The body, head, skeleton, hair and mesh code are new, with proportions estimated from general knowledge of the breeds. No scans, photographs, imported models or likeness of a real dog. |
| voice.sh | New implementation of the project's documented offline speech processing recipe. No voices or binaries. |
| icon.png and .github/social-preview.png | Rendered by [ci/icon.js](ci/icon.js) from the human above, so nobody real is shown. |
| Studio, registry, tools, 3D clock and examples | New Foundry work. GLBs generated from the recipes below. Studio image captured locally with procedural lighting. The Pages build serves selected Three.js modules with their MIT license (three-LICENSE.txt). |

```sh
node tools/make.js clock clock.glb
node tools/make.js clock walnut.glb '{"diameter":0.45,"rim":"walnut","numbers":"roman","ticks":60,"second":37}'
node tools/make.js shaker shaker.glb
node tools/make.js jigger jigger.glb
node tools/make.js bottle bottle.glb
node tools/make.js mug mug.glb
node tools/make.js mug cappuccino.glb '{"height":0.06,"radius":0.048,"bowl":1,"wall":0.0035,"handle":0.015,"tube":0.005,"attachment":0.036}'
node tools/make.js saucer saucer.glb '{"well":0.027}'
node tools/make.js spoon spoon.glb
node tools/make.js glass mixing.glb '{"shape":"mixing"}'
node tools/make.js bottle dash.glb '{"shape":"dash","liquid":"amber"}'
node tools/make.js bottle shelf-bottle.glb '{"shape":"malt","glass":"clear","liquid":"amber","level":0.6,"closure":"screw","detail":"shelf"}'
node tools/make.js spoon bar-spoon.glb '{"style":"bar","length":0.29}'
node tools/make.js strainer strainer.glb
node tools/make.js scoop scoop.glb
node tools/make.js corkscrew corkscrew.glb
node tools/make.js coaster coaster.glb '{"wet":0.8}'
node tools/make.js toolMat tool-mat.glb '{"detail":"low"}'
node tools/make.js fridge fridge.glb
node tools/make.js glassShelf glass-shelf.glb
node tools/make.js lamp lamp.glb
node tools/make.js taps taps.glb
node tools/make.js espresso espresso.glb
node tools/make.js grinder grinder.glb
node tools/make.js jug jug.glb
node tools/make.js bean bean.glb '{"segments":48}'
node tools/make.js stool stool.glb
node tools/make.js banquette banquette.glb
node tools/make.js loungeTable lounge-table.glb
node tools/make.js waterfront ferry.glb
node tools/make.js waterfront harbour.glb '{"item":"harbour","motion":"passing","size":1.75}'
node tools/make.js belongings belongings.glb
node tools/make.js loftBed loft-bed.glb
node tools/make.js loftBed loft-bed-furnished.glb '{"computer":"desktop","lamp":"table","books":"stack","headphones":"stand","bedding":"unmade"}'
node tools/make.js oktoberfest stein.glb
node tools/make.js newYear balloons.glb
node tools/make.js summer maypole.glb
node tools/make.js winter wreath.glb '{"piece":"wreath"}'
node tools/make.js gramophone gramophone.glb '{"segments":64}'
node tools/make.js bell bell.glb
node tools/make.js chalkboard chalkboard.glb '{"stand":"easel"}'
node tools/make.js snacks crisps.glb
node tools/make.js snacks pretzels.glb '{"food":"pretzels"}'
node tools/make.js snacks crayfish.glb '{"food":"crayfish"}'
node tools/make.js palm palm.glb
node tools/make.js drink beer.glb '{"glass":"beerMug","colour":"#e4a826","foam":0.02}'
node tools/make.js drink whisky.glb '{"glass":"tumbler","colour":"#a8500a","top":"none","fizz":0,"ice":3}'
node tools/make.js drink long-drink.glb '{"glass":"highball","colour":"#dce6e2","top":"none","ice":4,"iceSize":0.026,"garnish":"limeWheel"}'
node tools/make.js drink irish-coffee.glb '{"glass":"irish","colour":"#1a0a05","top":"cream","fizz":0}'
node tools/make.js drink cappuccino-rosetta.glb '{"glass":"cappuccino","colour":"#2a1108","top":"rosetta","fizz":0}'
node tools/make.js glass goblet.glb '{"shape":"belgian"}'
node tools/make.js glass irish.glb '{"shape":"irish"}'
node tools/make.js glass beer-mug.glb '{"shape":"beerMug"}'
node tools/make.js glass coupe.glb '{"shape":"coupe"}'
node tools/make.js slab herringbone.glb
node tools/make.js slab marble.glb '{"finish":"marble","width":1.2,"depth":0.6,"thickness":0.03}'
node tools/make.js slab counter-top.glb '{"finish":"varnish","width":1.8,"depth":0.6,"thickness":0.06}'
node tools/make.js counterFront counter-front.glb
node tools/make.js cofferedCeiling ceiling.glb
node tools/make.js board board.glb '{"length":0.6,"width":0.18,"thickness":0.032,"seed":7}'
node tools/make.js human woman.glb '{"height":1.68,"figure":0,"age":34,"skin":"tan","seed":12,"freckles":0.25,"hair":"waves","hairColour":"espresso","shirt":"ochre","trousers":"navy","smile":0.35}'
node tools/make.js human alpine.glb '{"height":1.75,"age":42,"skin":"tan","hair":"short","shirt":"white","top":"button-up","trousers":"navy","hat":"felt","hatColour":"green","shoeStyle":"leather","shoes":"charcoal"}'
node tools/make.js human checked-shirt.glb '{"height":1.75,"age":34,"figure":0,"hair":"chignon","skin":"tan","shirt":"navy","trousers":"charcoal","top":"button-up","pattern":"checks"}'
node tools/make.js human walker.glb '{"height":1.72,"skin":"tan","shirt":"teal","trousers":"navy","skeleton":"humanoid","animation":"walk","hold":"right-mug"}'
node tools/make.js human older-man.glb '{"height":1.8,"age":70,"weight":0.4,"skin":"fair","complexion":"weathered","hair":"side-parting","beard":"full","hairColour":"brown","grey":0.7,"eyes":"blue","shirt":"navy","trousers":"sand","jaw":0.4}'
node tools/make.js dog beagle.glb
node tools/make.js dog sleeping-spitz.glb '{"breed":"spitz","pose":"sleeping","collar":"teal"}'
```

The saved skins come from the MakeHuman community asset packs
[skins01](https://static.makehumancommunity.org/assets/assetpacks/skins01.html) and
[skins02](https://static.makehumancommunity.org/assets/assetpacks/skins02.html).
UntappdBolaget checked each one's CC0 entry in the pack's catalogue.

| Name | Author and asset |
| --- | --- |
| freckled | MargaretToigo, toigo_light_skin_female_freckles (skins01) |
| mottled | CutOff3D, cutoff3d_indian_female_enhanced (skins01) |
| mature | OnlyTheGhosts, onlytheghosts_middle_aged_eurasian_female (skins01) |
| lined | OnlyTheGhosts, onlytheghosts_old_eurasian_female (skins01) |
| speckled | MargaretToigo, toigo_light_skin_male_freckles (skins02) |
| even | MargaretToigo, toigo_light_skin_male_bronze (skins02) |
| rugged | Mindfront, mindfront_skin_male_african_middleage (skins02) |
| weathered | OnlyTheGhosts, onlytheghosts_old_eurasian_male (skins02) |
| sunny | MargaretToigo, toigo_light_skin_male_ginger (skins02) |

Three.js is installed separately. FFmpeg and Piper are optional local tools.
External inputs and outputs derived from them need independent review.
No labels, branded artwork, private scenes, personal likenesses, text corpora,
recordings, third-party models or application histories are included.
