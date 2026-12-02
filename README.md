# wric_research_2016-2026
This is a repository to host an interactive website for easy exploration, interaction and visualization of the data extraction table from "Mapping Whole-Room Indirect Calorimetry Research and Reporting Practices: A Systematic Scoping Review", entailing all papers published since 2016 up until end of July 2026.

## Local preview

This is a static site (`index.html` + `assets/`) with no build step — it reads `data_extraction_polished.csv` directly in the browser. Because browsers block `fetch()` on plain `file://` paths, serve the folder with any static HTTP server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

**This data is unpublished — keep this repository private.** Do not push to GitHub Pages or make the repo public until the paper is published. Once it is, switch the repo to public and enable the Pages workflow.

