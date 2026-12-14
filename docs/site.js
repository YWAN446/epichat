// The top bar and the footer, shared by every page, and the stage tabs of the overview.
(function () {
  const APP = "https://epichat-ai.vercel.app";
  const NAV_LINKS = [
    { href: "index.html", label: "Overview" },
    { href: "docs.html", label: "Reference" },
    { href: "about.html", label: "Team" },
    { href: "privacy.html", label: "Privacy" },
    { href: "terms.html", label: "Terms" },
  ];
  const CURRENT = (document.body.dataset.page || "index") + ".html";

  document.documentElement.classList.add("js");

  function mountNav() {
    const host = document.querySelector("[data-mount='nav']");
    if (!host) return;
    host.innerHTML = `
      <nav class="nav" aria-label="Site">
        <div class="nav-inner">
          <a href="index.html" class="brand">
            <img src="brand/epichat-icon.png" alt="" class="brand-mark" width="32" height="32">
            <span>EpiChat</span>
          </a>
          <button class="nav-burger" type="button" aria-expanded="false">Menu</button>
          <div class="nav-links">
            ${NAV_LINKS.map((l) => `<a href="${l.href}"${l.href === CURRENT ? ' aria-current="page"' : ""}>${l.label}</a>`).join("")}
          </div>
          <a href="${APP}" class="btn small">Open EpiChat</a>
        </div>
      </nav>`;
    const nav = host.querySelector(".nav");
    const burger = host.querySelector(".nav-burger");
    burger.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      burger.setAttribute("aria-expanded", String(open));
      burger.textContent = open ? "Close" : "Menu";
    });
  }

  function mountFooter() {
    const host = document.querySelector("[data-mount='footer']");
    if (!host) return;
    host.innerHTML = `
      <footer class="site">
        <div class="wrap">
          <div class="cols">
            <div class="about">
              <a href="index.html" class="brand">
                <img src="brand/epichat-icon.png" alt="" class="brand-mark" width="26" height="26">
                <span>EpiChat</span>
              </a>
              <p>An assistant that sets up, runs and explains epidemic simulations in Starsim. A research prototype from Emory University.</p>
            </div>
            <div>
              <h4>EpiChat</h4>
              <ul>
                <li><a href="${APP}">Open the app</a></li>
                <li><a href="index.html">Overview</a></li>
                <li><a href="docs.html">Reference</a></li>
                <li><a href="about.html">Team</a></li>
              </ul>
            </div>
            <div>
              <h4>Terms and code</h4>
              <ul>
                <li><a href="privacy.html">Privacy notice</a></li>
                <li><a href="terms.html">Terms of use</a></li>
                <li><a href="https://github.com/YWAN446/epichat">Source on GitHub</a></li>
                <li><a href="https://starsim.org">Starsim</a></li>
              </ul>
            </div>
            <div>
              <h4>Contact</h4>
              <ul>
                <li><a href="mailto:yuke.wang@emory.edu">yuke.wang@emory.edu</a></li>
                <li>CIDMATH, Rollins School of Public Health, Emory University</li>
              </ul>
            </div>
          </div>
          <div class="bottom">© Copyright 2026. Emory CIDMATH. All Rights Reserved.</div>
        </div>
      </footer>`;
  }

  // The walkthrough: the six stages as tabs, one shown at a time. Without this script all six show in order.
  function mountStages() {
    const strip = document.querySelector(".stage-strip");
    if (!strip) return;
    const tabs = [...strip.querySelectorAll("[role='tab']")];
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
    function show(index, focus) {
      tabs.forEach((tab, i) => {
        tab.setAttribute("aria-selected", String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      if (focus) tabs[index].focus();
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => show(i, false));
      tab.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (step) { event.preventDefault(); show((i + step + tabs.length) % tabs.length, true); }
        if (event.key === "Home") { event.preventDefault(); show(0, true); }
        if (event.key === "End") { event.preventDefault(); show(tabs.length - 1, true); }
      });
    });
    strip.hidden = false;
    show(0, false);
  }

  // The reference page's list of sections: marks the one being read.
  function mountToc() {
    const links = [...document.querySelectorAll(".toc a")];
    if (!links.length || !("IntersectionObserver" in window)) return;
    const byId = new Map(links.map((link) => [link.getAttribute("href").slice(1), link]));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((link) => link.classList.remove("on"));
        byId.get(entry.target.id).classList.add("on");
      }
    }, { rootMargin: "-80px 0px -70% 0px" });
    for (const id of byId.keys()) {
      const heading = document.getElementById(id);
      if (heading) observer.observe(heading);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    mountNav();
    mountFooter();
    mountStages();
    mountToc();
  });
})();
