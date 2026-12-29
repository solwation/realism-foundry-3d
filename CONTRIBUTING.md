# Contribute a reusable improvement

1. Start with a real object or a reproducible defect. Record dimensions, units,
   reference rights, front, origin and contact points. Separate measured values
   from artistic estimates.
2. Keep the old preset. Add a parameter or a new generator with sensible bounds.
   To add a finish, register a name in src/materials.js with an sRGB colour,
   metalness and roughness. For example, try a matte clay preset with
   `{ color: 0xb16952, metalness: 0, roughness: .78 }`. Optional detail functions
   return a colour map and a linear roughness map with roughness in green.
3. Preview the old and new finish under the same light. Inspect scale against
   a familiar object, intersections, seams, silhouette and grazing reflections.
   Compare a close view with the smallest intended screen size.
4. Add an offline test, a recipe and a provenance row. Run npm test and reload
   exported files. Submit the small change here before updating consuming apps.
   Include only work you are authorized to distribute under MIT.
5. Maintainers release a versioned tag and explain visual changes and migration.
   Every consumer can then [update the same source](UPSTREAM.md).
