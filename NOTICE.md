# Attribution and scope

The three-legged MoonFall model is an independent reconstruction based on NASA/JPL-Caltech reference imagery. Credit NASA/JPL-Caltech for the visual reference. The December GLB, material groups, dimensions, collision proxies, estimated physical parameters and control models are a simulation interpretation. No NASA or JPL endorsement is implied.

- [NASA MoonFall drone gallery](https://www.nasa.gov/gallery/moonfall-drones/)
- [NASA/JPL-Caltech MoonFall design update](https://www.nasa.gov/missions/moonfall/nasas-moonfall-lunar-drones-taking-shape-at-jpl/)
- [NASA media and identifier guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/)

The web application adapts code, styling, surface data and the texture-generation pipeline from [PastorD/promise-rover-models, commit 181ec50ed5e2011c8b79cd304f948502c4434f7c](https://github.com/PastorD/promise-rover-models/tree/181ec50ed5e2011c8b79cd304f948502c4434f7c). Copyright (c) 2026 PROMISE reconstruction contributors. Its MIT code notice is retained in LICENSE. The hop solver and visual model are derived from the MoonFall work for this project.

The polar map and terrain tiles in `web/data/polar/` derive from the [LRO Lunar Orbiter Laser Altimeter gridded polar product LDEM_80S_80M, V2.0](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.lbl). Credit David E. Smith and the LRO LOLA Team, NASA Goddard Space Flight Center, NASA Planetary Data System, LRO-L-LOLA-4-GDR-V1.0. The mission grid preserves the half-metre sample values. The overview averages 8 × 8 pixels. The application adds its own hillshade, interpolation, landing pad and procedural surface details. Preset coordinates for named ridges, craters, rims and massifs follow NASA’s [Lunar Surface Data Book, Rev A, Table A2-2](https://ntrs.nasa.gov/citations/20230007818). These coordinates identify reference locations and imply no landing recommendation.

The Mons Mouton data in web/data/mons-mouton.json are cropped and resampled from NASA GSFC's Lunar Reconnaissance Orbiter Laser Altimeter adjusted Site20 surface grid via PROMISE. See [LOLA surface grids and uncertainties](https://pgda.gsfc.nasa.gov/products/78). Reference coordinates and the Apollo 17 photometric analogue follow [lunar-terrain-blender](https://github.com/PastorD/lunar-terrain-blender). Photometry follows the LROC WAC Hapke parameter map by [Sato et al.](https://doi.org/10.1002/2013JE004580). Synthetic obstacles and approximate lighting are simulation effects.

The MIT license covers the software and documentation. NASA source and derived visualization assets, terrain data, and third-party dependencies remain separate. The static distribution includes Three.js (MIT), MuJoCo (Apache 2.0) and Space Grotesk and IBM Plex Mono (SIL Open Font License) with their license texts under vendor/.
