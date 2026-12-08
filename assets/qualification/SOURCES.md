# Photographic qualification source

`grace_hopper.jpg` is the 512 × 600 copy distributed in Matplotlib's
`mpl-data/sample_data`. Its embedded JPEG comment records the source as
<https://commons.wikimedia.org/wiki/File:Grace_Hopper.jpg>.

The source page identifies the official U.S. Navy portrait of Commodore
Grace M. Hopper, taken by **James S. Davis on 20 January 1984**, as public
domain. Its Navy catalog reference is NH 96919-KN. The image depicts Hopper
in uniform; its use here is a converter qualification fixture and implies
no endorsement.

Provenance checked 8 December 2026:

- <https://commons.wikimedia.org/wiki/File:Grace_Hopper.jpg>
- <https://www.history.navy.mil/our-collections/photography/numerical-list-of-images/nhhc-series/nh-series/NH-96000/NH-96919-KN.html>
- <https://github.com/matplotlib/matplotlib/blob/main/lib/matplotlib/mpl-data/sample_data/grace_hopper.jpg>

The committed JPEG is the local Matplotlib copy, not a fresh download. The
fixture generator resizes it proportionally with Lanczos resampling and pads
it to 640 × 640 with RGB (12, 12, 12). It records both original and derived
SHA-256 hashes in the fixture manifest. The generated photograph is **not**
included in the CC0 dedication for the twelve procedural illustrations.
