/**
 * 공개 사이트의 방문자 스크립트 (설계 31). 빌드가 esbuild로 압축해 모든 페이지의 <head> 끝에 통째로 넣는다
 * (scripts/site-script.ts). 화면을 그리기 전에 실행되어 깜빡임이 없다.
 * 검색(search-client.ts)·댓글(comments-client.ts)은 그 페이지에만 붙는 다른 파일.
 *
 * 실행 순서가 중요하다:
 * 1. 그리기 전: js 표시 → enter-pending → 기억한 테마
 * 2. 그리기 전: 기억한 언어가 다르면 이동하고 거기서 끝냄 (아래의 누르기·들어오기 처리를 걸지 않음)
 * 3. 문서를 다 읽으면: 테마 버튼·접기 → 태그 줄이기·아카이브·태그 찾기·메뉴 → 마지막에 들어오는 움직임
 * 4. 누를 때: 언어 기억·테마·복사가 먼저, 나가는 움직임이 나중
 *
 * 1단계라 이름은 예전 한 줄짜리 그대로다 (압축 결과가 예전과 같은지로 확인). 이름 바꾸기·파일 나누기는 2단계.
 */

/** 접히거나 흐려지는 중인 칸: _a = 지금 도는 애니메이션, _s = 그 애니메이션이 가는 쪽 (보임/숨김) */
interface Folding extends HTMLElement {
  _a?: Animation | null;
  _s?: boolean;
}

/** 데이터 절약·느린 연결 정보 (일부 브라우저에만 있음) */
interface NavigatorWithConnection extends Navigator {
  connection?: { saveData?: boolean; effectiveType?: string };
}

type Timer = ReturnType<typeof setTimeout> | number;

(function () {
  /** K·T = localStorage 이름 (언어, 테마), d = <html> */
  var K = "lang", T = "theme", d = document.documentElement;
  // <html>에 js 표시 → CSS가 복사 버튼 등을 보여 줌 (JS가 꺼지면 안 보임)
  d.classList.add("js");

  /** 기기 설정 "동작 줄이기" */
  var R = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 들어오는 움직임 준비: 가운데를 숨겨 둠. 혹시 멈춰도 1.5초 뒤 숨김을 풂
  if (!R) {
    d.classList.add("enter-pending");
    setTimeout(function () {
      d.classList.remove("enter-pending");
    }, 1500);
  }

  // ── 라이트/다크 (설계 13-7) ─────────────────────────
  // 기본은 기기 설정 (CSS의 prefers-color-scheme). 머리글 버튼(data-theme-toggle)을 누르면 반대 모드로 바꾸고 기억.
  // 기억한 모드는 그리기 전에 <html data-theme="light|dark">로 → 깜빡임 없음. CSS가 data-theme을 기기 설정보다 먼저 봄

  try {
    var m = localStorage.getItem(T);
    if (m === "dark" || m === "light") d.setAttribute("data-theme", m);
  } catch (e) {}

  /** 지금 다크인지 */
  function dark(): boolean {
    var v = d.getAttribute("data-theme");
    return v === "dark" || (v !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  }

  /** 버튼의 aria-pressed = 지금 다크인지 */
  function sync(): void {
    var g = document.querySelector("[data-theme-toggle]");
    if (g) g.setAttribute("aria-pressed", String(dark()));
  }

  /** 모드를 바꾸고 기억 */
  function M(n: string): void {
    d.setAttribute("data-theme", n);
    try {
      localStorage.setItem(T, n);
    } catch (x) {}
    sync();
  }

  /** 물결 전환 중이면 1 (그동안 다시 누르면 무시) */
  var B = 0;

  /**
   * 버튼으로 바꿀 때 물결 (설계 16-19): View Transitions로 화면을 찍어 두고 바꾼 뒤, 다크 쪽 화면을 물결 모양 clip-path로 자름.
   * 라이트→다크 = 새 화면(다크)이 아래에서 차오름, 다크→라이트 = 옛 화면(다크)이 위에서부터 빠짐. 0.7초, 물결 12px(가운데서 가장 크고 끝에서 0).
   * 좌표는 %(+ 물결 px): 화면 배율이 100%가 아니면 전환 화면 크기가 소수라, innerHeight(정수)로 그리면 맨 아래가 덜 덮여 흰 줄이 보였음 (2026-11-20).
   * 지원 안 하는 브라우저·동작 줄이기면 바로 바뀜. 기기 설정이 바뀔 때는 움직임 없음
   */
  function V(n: string): void {
    if (B) return;
    if (R || !document.startViewTransition || !d.animate) {
      M(n);
      return;
    }
    B = 1;
    // 물결 모양 43장을 미리 계산해 Web Animations로 재생
    var up = n === "dark", k: Keyframe[] = [], N = 42;
    for (var j = 0; j <= N; j++) {
      var s = j / N,
        e = s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2,
        y = 100 * (1 - (up ? e : 1 - e)),
        a = 12 * Math.sin(Math.PI * s),
        ph = s * 4,
        p: string[] = [];
      for (var i = 0; i <= 24; i++) {
        var q = i / 24;
        p.push((q * 100).toFixed(2) + "% calc(" + y.toFixed(3) + "% + " + (a * Math.sin(q * Math.PI * 3 + ph) + a * 0.5 * Math.sin(q * Math.PI * 7 - ph * 1.3)).toFixed(1) + "px)");
      }
      p.push("100% 100%", "0% 100%");
      k.push({ clipPath: "polygon(" + p.join(",") + ")" });
    }
    d.classList.add(up ? "wave-up" : "wave-down");
    var v = document.startViewTransition(function () {
      M(n);
    });
    var an: Animation | undefined;
    v.ready.then(function () {
      // 끝 모양 유지(fill: forwards): 전환이 정리되기 전 한 프레임 동안 옛 화면이 다시 보이지 않게
      an = d.animate(k, { duration: 700, easing: "linear", fill: "forwards", pseudoElement: up ? "::view-transition-new(root)" : "::view-transition-old(root)" });
    });
    // 전환이 끝나면 cancel (안 지우면 끝 모양이 다음 전환 화면에 남음)
    v.finished.then(function () {
      if (an) an.cancel();
      d.classList.remove("wave-up", "wave-down");
      B = 0;
    }, function () {
      if (an) an.cancel();
      d.classList.remove("wave-up", "wave-down");
      B = 0;
    });
  }

  // ── 언어 메뉴 (설계 16-16, 시안 G-2) ─────────────────
  // 지구본 + KO/EN 버튼(.lang-button)을 누르면 .lang-menu에 open을 붙였다 뗌 (aria-expanded 같이). CSS가 목록을 버튼 아래 오른쪽 맞춤으로.
  // 목록 바깥을 누르면·Esc면 닫음. 뒤로 가기로 돌아오면 닫힌 채. JS가 꺼지면 버튼이 안 보이고 목록이 글자 링크로

  /** 열기·닫기. f = 버튼으로 초점 */
  function L(o: boolean, f?: boolean): void {
    var w = document.querySelector(".lang-menu");
    if (!w) return;
    w.classList.toggle("open", o);
    var b = w.querySelector<HTMLElement>(".lang-button");
    if (b) {
      b.setAttribute("aria-expanded", String(o));
      if (f) b.focus();
    }
  }
  addEventListener("keydown", function (e) {
    var w = document.querySelector(".lang-menu.open");
    if (w && e.key === "Escape") L(false, true);
  });

  // ── 접기 ───────────────────────────────────────────

  /** 아카이브 활동 (설계 15-8): 주소 조각(#activity-n)이 가리키는 곳 안의 <details>를 펼침. 나머지는 닫힌 채 */
  function hash(): void {
    var i = location.hash.slice(1), e = i && document.getElementById(i), t = e && e.querySelector("details");
    if (t) t.open = true;
  }
  addEventListener("hashchange", hash);

  document.addEventListener("DOMContentLoaded", function () {
    sync();
    hash();
    // 홈 태그 카드 (설계 15-4·16-7)는 좁은 화면(799px 이하)이면 처음에 접음. JS가 꺼지면 펼친 채
    if (matchMedia("(max-width: 799px)").matches) ([] as Element[]).forEach.call(document.querySelectorAll(".home-tags"), function (x) {
      x.removeAttribute("open");
    });
    // 글 목차 (설계 16-3)는 글 위로 오는 폭(899px 이하)이면 처음에 접음.
    // 옆 칸에 있는 넓은 화면은 접기 없음 (제목을 눌러도·Enter도) → 좁았다가 넓어지면 다시 펼침 (2026-11-12)
    var W = matchMedia("(min-width: 900px)"), O = document.querySelector(".post-side .toc");
    if (O) {
      if (!W.matches) O.removeAttribute("open");
      O.querySelector("summary")!.addEventListener("click", function (e) {
        if (W.matches) e.preventDefault();
      });
      W.addEventListener("change", function (e) {
        if (e.matches) O!.setAttribute("open", "");
      });
    }
  });

  // ── 언어 기억·자동 이동 (설계 12-11) ─────────────────
  // 기억한 언어가 이 페이지 언어와 다르면 같은 페이지의 그 언어 주소(<html data-path-{언어}>)로 바로 이동.
  // 주소에 ?lang= 이 있으면 이동하지 않음 (미번역 팝업의 [한국어로 읽기] 등 한 번만 다른 언어로 볼 때).
  // 저장이 막힌 브라우저는 아무것도 안 함. 봇은 이동을 따라가지 않음

  try {
    var s = localStorage.getItem(K);
    if (s && s !== d.lang && !/[?&]lang=/.test(location.search)) {
      var p = d.getAttribute("data-path-" + s);
      if (p) {
        location.replace(p + location.hash);
        // 여기서 끝: 아래 처리를 걸지 않음
        return;
      }
    }
  } catch (e) {}

  // ── 누르기: 언어 메뉴·언어 기억·테마·코드 복사 ────────

  document.addEventListener("click", function (e) {
    var t = e.target && (e.target as Element).closest ? (e.target as Element) : null;
    if (!t) return;
    if (t.closest(".lang-button")) {
      L(!document.querySelector(".lang-menu.open"));
      return;
    }
    if (!t.closest(".lang-switch")) L(false);
    // 언어 선택(data-set-lang)을 누르면 그 언어를 기억
    var a = t.closest("a[data-set-lang]");
    if (a) try {
      localStorage.setItem(K, a.getAttribute("data-set-lang")!);
    } catch (x) {}
    if (t.closest("[data-theme-toggle]")) {
      V(dark() ? "light" : "dark");
      return;
    }
    // 코드 복사 (설계 13-6): 줄마다 .code-text, 지운 줄(.line-del)은 빼고 → 잠깐 data-copied
    // (관리자 미리보기 admin-ui/assets/code-blocks.js와 같은 규칙)
    var b = t.closest(".code-copy"), c = b && b.closest(".code-block");
    if (!c || !navigator.clipboard) return;
    var l = ([] as Element[]).slice.call(c.querySelectorAll(".line")).filter(function (n) {
      return !n.classList.contains("line-del");
    }).map(function (n) {
      var x = n.querySelector(".code-text");
      return x ? x.textContent : "";
    });
    navigator.clipboard.writeText(l.join("\n")).then(function () {
      b!.setAttribute("data-copied", "true");
      setTimeout(function () {
        b!.removeAttribute("data-copied");
      }, 1500);
    });
  });

  // ── 다음 페이지 미리 받기 (설계 16-17) ────────────────
  // 페이드아웃 동안 로딩이 겹치게: 같은 사이트 페이지 링크에 마우스를 0.07초 올리면·터치가 닿으면·키보드 초점이 가면·늦어도 누를 때
  // <link rel="prefetch">를 하나 붙임. 지원 안 하는 브라우저는 그냥 무시

  /** P = 이미 받은 주소, H = 올려 둔 시간 재기 */
  var P: Record<string, number> = {}, H: Timer | undefined;

  /** 이벤트가 난 링크 */
  function A(e: Event): HTMLAnchorElement | null {
    return e.target && (e.target as Element).closest ? (e.target as Element).closest<HTMLAnchorElement>("a[href]") : null;
  }

  /**
   * 움직이며 옮겨 갈 링크면 그 주소, 아니면 null (새 탭·다운로드·다른 사이트·RSS/JSON·같은 페이지 안 #이동 제외).
   * 지금 페이지 자기 자신 링크(예: 글 탭에서 [글])는 # 이 없으면 포함 (2026-11-12 고침)
   */
  function U(a: HTMLAnchorElement | null): URL | null {
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
    var u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /[.](xml|json)$/.test(u.pathname)) return null;
    if (u.pathname === location.pathname && u.search === location.search && u.hash) return null;
    return u;
  }

  /** 미리 받기: 한 주소(# 뺀) 한 번, 지금 페이지는 안 받음. 데이터 절약·2G면 안 함 */
  function F(a: HTMLAnchorElement | null): void {
    var u = U(a);
    if (!u) return;
    u.hash = "";
    var h = u.href, c = (navigator as NavigatorWithConnection).connection;
    if (P[h] || h === location.href.split("#")[0] || (c && (c.saveData || /2g/.test(c.effectiveType || "")))) return;
    P[h] = 1;
    var l = document.createElement("link");
    l.rel = "prefetch";
    l.href = h;
    document.head.appendChild(l);
  }
  document.addEventListener("mouseover", function (e) {
    var a = A(e);
    clearTimeout(H);
    if (a) H = setTimeout(function () {
      F(a);
    }, 70);
  });
  document.addEventListener("mouseout", function () {
    clearTimeout(H);
  });
  document.addEventListener("touchstart", function (e) {
    F(A(e));
  }, { passive: true });
  document.addEventListener("focusin", function (e) {
    F(A(e));
  });

  // ── 태그 줄 줄이기 (설계 20-3) ───────────────────────

  /** .tag-clamp[data-lines=n] 안의 태그가 n줄을 넘으면 넘친 것을 숨기고 끝에 "… +k" (title = 숨은 태그) */
  function C(): void {
    ([] as HTMLElement[]).forEach.call(document.querySelectorAll(".tag-clamp"), function (b) {
      var o = b.querySelector(".tag-more");
      if (o) b.removeChild(o);
      var t = ([] as HTMLElement[]).slice.call(b.children);
      t.forEach(function (x) {
        x.hidden = false;
      });
      /** rows = 줄마다의 위치 (4px 안쪽 차이는 같은 줄) */
      var n = Number(b.getAttribute("data-lines")) || 1, rows: number[] = [];
      t.forEach(function (x) {
        var y = x.offsetTop;
        if (!rows.some(function (r) {
          return Math.abs(r - y) < 4;
        })) rows.push(y);
      });
      rows.sort(function (a, c) {
        return a - c;
      });
      if (rows.length <= n) return;
      var lim = rows[n]! - 3, h = t.filter(function (x) {
        return x.offsetTop >= lim;
      }), m = document.createElement("span");
      m.className = "tag tag-more";
      b.appendChild(m);
      function f() {
        t.forEach(function (x) {
          x.hidden = h.indexOf(x) >= 0;
        });
        m.textContent = "… +" + h.length;
        m.title = h.map(function (x) {
          return x.textContent;
        }).join(" ");
      }
      f();
      // "… +k"가 다음 줄로 밀리면 하나씩 더 숨김
      while (m.offsetTop >= lim && h.length < t.length) {
        h.unshift(t[t.length - h.length - 1]!);
        f();
      }
    });
  }

  // 창 크기가 바뀌면 다시
  var CT: Timer = 0;
  addEventListener("resize", function () {
    clearTimeout(CT);
    CT = setTimeout(C, 150);
  });
  addEventListener("load", C);

  // ── 아카이브 보일 것 고르기 (설계 20-6·30-3·30-8) ──────

  /**
   * Tech·Life(data-archive-side)와 종류(data-archive-kind)를 켜고 끔 → 안 보일 줄은 접히고, 빈 해 카드·연도 링크도 숨김.
   * localStorage "archive-graph" {off}에 기억, 처음엔 Life 꺼짐
   */
  function AK(): void {
    var g = document.querySelector("[data-archive-graph]");
    if (!g) return;
    /** 몇 번째 고르기인지 (앞서 누른 것의 끝맺음이 나중 것을 건드리지 않게) */
    var AG = 0;
    var S = { tech: ["post", "note", "project", "activity"], life: ["travel", "daily"] }, st: { off: string[] } = { off: ["life"] };
    try {
      var sv = JSON.parse(localStorage.getItem("archive-graph") || "null");
      if (sv && sv.off instanceof Array) st = sv;
    } catch (e) {}

    /** 켜져 있는지 (쪽 또는 종류) */
    function on(k: string): boolean {
      return st.off.indexOf(k) < 0;
    }
    /** 종류가 속한 쪽 */
    function so(k: string): string {
      return S.life.indexOf(k) >= 0 ? "life" : "tech";
    }
    /** 줄이 보이는지 = 종류 켜짐 && 쪽 켜짐 */
    function vis(k: string): boolean {
      return on(k) && on(so(k));
    }

    /** 종류 → 단추 */
    var E: Record<string, { b: Element }> = {};
    ([] as Element[]).forEach.call(g.querySelectorAll("[data-archive-kind]"), function (b) {
      E[b.getAttribute("data-archive-kind")!] = { b: b };
    });

    /** 연도 링크: 0.16초 흐려짐. 같은 쪽으로 가는 중이면 그대로 둠 */
    function fade(el: Folding, show: boolean, anim: boolean): void {
      if (el._a) {
        if (el._s === show) return;
        el._a.cancel();
        el._a = null;
      } else if (show === !el.hidden) return;
      el._s = show;
      if (!anim) {
        el.hidden = !show;
        return;
      }
      el.hidden = false;
      var an = el._a = el.animate([{ opacity: show ? 0 : 1 }, { opacity: show ? 1 : 0 }], { duration: 160, easing: "ease-out", fill: "forwards" });
      an.onfinish = function () {
        if (!show) el.hidden = true;
        an.cancel();
        if (el._a === an) el._a = null;
      };
    }

    /**
     * 줄·해 카드: 흐려진 뒤 높이가 줄어듦 (0.36초, 펼칠 때는 거꾸로). 테두리는 음수 여백으로 상쇄 (끝나기 직전 끊김 고침, 2026-12-06).
     * 끝나면 done
     */
    function fold(el: Folding, show: boolean, anim: boolean, done?: (() => void) | null): void {
      if (el._a) {
        if (el._s === show) {
          if (done) done();
          return;
        }
        el._a.cancel();
        el._a = null;
      } else if (show === !el.hidden) {
        if (done) done();
        return;
      }
      el._s = show;
      if (!anim) {
        el.hidden = !show;
        if (done) done();
        return;
      }
      el.hidden = false;
      /** F = 펼친 모양, H = 자리는 그대로 안 보임(가운데), Z = 접힌 모양 */
      var cs = getComputedStyle(el),
        bw = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0),
        F: Keyframe = { height: el.offsetHeight + "px", minHeight: cs.minHeight, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: cs.marginBottom, opacity: 1 },
        Z: Keyframe = { height: "0px", minHeight: "0px", paddingTop: "0px", paddingBottom: "0px", marginBottom: -bw + "px", opacity: 0 },
        H: Keyframe = {};
      for (var x in F) H[x] = F[x];
      H.opacity = 0;
      H.offset = 0.5;
      if (show) {
        Z.easing = "ease-in-out";
        H.easing = "ease-out";
      } else {
        F.easing = "ease-out";
        H.easing = "ease-in-out";
      }
      el.style.overflow = "hidden";
      var an = el._a = el.animate(show ? [Z, H, F] : [F, H, Z], { duration: 360, fill: "forwards" });
      an.onfinish = function () {
        if (!show) el.hidden = true;
        el.style.overflow = "";
        an.cancel();
        if (el._a === an) el._a = null;
        if (done) done();
      };
    }

    /** 지금 켜진 것대로 화면을 맞춤. anim = 움직이며 */
    function ap(anim: boolean): void {
      ([] as Element[]).forEach.call(g!.querySelectorAll("[data-archive-side]"), function (b) {
        b.setAttribute("aria-pressed", String(on(b.getAttribute("data-archive-side")!)));
      });
      for (var k in E) {
        E[k]!.b.setAttribute("aria-pressed", String(on(k)));
        // 쪽이 꺼지면 그 종류 단추는 흐리게 (켬/끔은 따로 기억)
        E[k]!.b.classList.toggle("is-muted", !on(so(k)));
      }
      /** any = 보일 줄이 하나라도 있는지, pend = 아직 접히는 중인 것 수 → 다 접힌 뒤에 빈 안내를 폄 */
      var any = false as boolean, gen = ++AG, pend = 1, em = document.querySelector<Folding>(".archive-filter-empty");
      function tick() {
        if (--pend === 0 && gen === AG && !any && em) fold(em, true, anim);
      }
      function out() {
        pend++;
        return tick;
      }
      ([] as Folding[]).forEach.call(document.querySelectorAll(".archive-year"), function (y) {
        var ls = ([] as Folding[]).slice.call(y.querySelectorAll(".archive-list > li[data-kind]")),
          ws = ls.map(function (li) {
            return vis(li.getAttribute("data-kind")!);
          }),
          v = ws.filter(Boolean).length,
          a = document.querySelector<Folding>(".archive-years a[href='#" + y.querySelector("h2")!.id + "']"),
          set = function () {
            ls.forEach(function (li, i) {
              fold(li, ws[i]!, false);
            });
          };
        if (v) any = true;
        if (!v) {
          // 그 해에 보일 줄이 없으면 해 카드째 접음
          if (a) fade(a, false, anim);
          var t = out();
          fold(y, false, anim, function () {
            set();
            t();
          });
        } else if (y.hidden || y._a) {
          set();
          if (a) fade(a, true, anim);
          fold(y, true, anim);
        } else {
          if (a) fade(a, true, anim);
          ls.forEach(function (li, i) {
            fold(li, ws[i]!, anim, ws[i] ? null : out());
          });
        }
      });
      if (any && em) fold(em, false, anim);
      tick();
    }

    function save() {
      try {
        localStorage.setItem("archive-graph", JSON.stringify(st));
      } catch (x) {}
    }
    /** 켜져 있으면 끄고, 꺼져 있으면 켬 */
    function flip(k: string): void {
      var i = st.off.indexOf(k);
      if (i < 0) st.off.push(k);
      else st.off.splice(i, 1);
      save();
    }
    g.addEventListener("click", function (ev) {
      var t = (ev.target as Element).closest ? (ev.target as Element).closest("[data-archive-side],[data-archive-kind]") : null;
      if (!t) return;
      flip((t.getAttribute("data-archive-side") || t.getAttribute("data-archive-kind"))!);
      ap(!R);
    });
    ap(false);
  }

  // ── 태그 찾기 (설계 26, 시안 G-1) ────────────────────

  /** 태그 모음의 검색칸: 맞은 글자를 칠하고, 맞은 태그와 그 부모만 남김. "/" 초점, Enter 첫 태그로, Esc 지움 */
  function TS(): void {
    var w = document.querySelector(".tag-search");
    if (!w) return;
    /** rs = 트리들, sd = Tech·Life 열, em = 없음 안내, ea·sp = 그 안의 글 검색 링크와 원래 주소, ls = 태그 전부 */
    var i = w.querySelector("input")!,
      m = w.querySelector(".tag-search-meta")!,
      c = w.parentNode!,
      RS = ".tag-tree-root,.tag-cloud",
      rs = ([] as HTMLElement[]).slice.call(c.querySelectorAll(RS)),
      sd = ([] as HTMLElement[]).slice.call(c.querySelectorAll("[data-tag-side]")),
      em = c.querySelector<HTMLElement>(".tag-search-empty"),
      ea = em && em.querySelector("a"),
      sp = ea ? ea.getAttribute("href") : "",
      ls = ([] as HTMLElement[]).slice.call(c.querySelectorAll(".tag-tree-root a.tag,.tag-cloud a.tag"));
    // 이름을 <span class="tag-name">에 옮겨 담음 (칠하기 쉽게)
    ls.forEach(function (a) {
      var t = a.firstChild!, s = document.createElement("span");
      s.className = "tag-name";
      a.setAttribute("data-name", t.nodeValue!.replace(/^#/, "").trim());
      a.insertBefore(s, t);
      t.nodeValue = " ";
    });

    function run() {
      var q = i.value.trim().toLowerCase().replace(/^#/, ""), n = 0;
      rs.forEach(function (r) {
        ([] as HTMLElement[]).forEach.call(r.querySelectorAll("li"), function (li) {
          li.hidden = !!q;
        });
      });
      ls.forEach(function (a) {
        var nm = a.getAttribute("data-name")!, k = q ? nm.toLowerCase().indexOf(q) : -1, s = a.querySelector(".tag-name")!;
        s.textContent = "";
        if (k < 0) {
          s.textContent = "#" + nm;
          return;
        }
        n++;
        s.appendChild(document.createTextNode("#" + nm.slice(0, k)));
        var mk = document.createElement("mark");
        mk.textContent = nm.slice(k, k + q.length);
        s.appendChild(mk);
        s.appendChild(document.createTextNode(nm.slice(k + q.length)));
        // 맞은 태그의 부모들도 보이게
        for (var p = a.parentNode as HTMLElement | null; p && !p.matches(RS); p = p.parentNode as HTMLElement | null) if (p.tagName === "LI") p.hidden = false;
      });
      // replace는 숫자를 글자로 바꿔 넣음
      m.textContent = m.getAttribute(q ? "data-some" : "data-all")!.replace("{n}", n as unknown as string).replace("{t}", ls.length as unknown as string);
      var no = !!q && !n;
      rs.forEach(function (r) {
        r.hidden = no;
      });
      sd.forEach(function (x) {
        x.hidden = !!q && !x.querySelector("mark");
      });
      if (em) {
        em.hidden = !no;
        if (ea) ea.href = sp + (no ? "?q=" + encodeURIComponent(i.value.trim()) : "");
      }
    }
    i.addEventListener("input", run);
    i.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        i.value = "";
        run();
      } else if (e.key === "Enter") {
        var f = ls.filter(function (a) {
          return a.querySelector("mark");
        })[0];
        if (f) {
          e.preventDefault();
          f.click();
        }
      }
    });
    addEventListener("keydown", function (e) {
      var t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
      e.preventDefault();
      i.focus();
    });
    run();
  }

  // ── 상단바 Tech ▾ / Life ▾ (설계 30-1) ───────────────

  /** 누르면 열고 닫음 (하나만). 바깥 누르기·Esc·초점이나 마우스가 벗어나면 닫음. 넓은 화면에서 올리면 열리는 것은 CSS */
  function NB(): void {
    var gs = ([] as HTMLElement[]).slice.call(document.querySelectorAll("[data-nav-group]"));
    if (!gs.length) return;
    function sh(g: Element, o: boolean): void {
      g.classList.toggle("open", o);
      g.querySelector("button")!.setAttribute("aria-expanded", String(o));
    }
    /** x만 빼고 모두 닫기 */
    function cl(x: Element | null): void {
      gs.forEach(function (g) {
        if (g !== x) sh(g, false);
      });
    }
    gs.forEach(function (g) {
      var b = g.querySelector("button")!;
      b.addEventListener("click", function () {
        var o = !g.classList.contains("open");
        cl(g);
        sh(g, o);
      });
      g.addEventListener("focusout", function (e) {
        if (!g.contains(e.relatedTarget as Node | null)) sh(g, false);
      });
      g.addEventListener("pointerleave", function (e) {
        if (e.pointerType === "mouse") sh(g, false);
      });
    });
    document.addEventListener("click", function (e) {
      var t = e.target as Element | null;
      if (!t || !t.closest || !t.closest("[data-nav-group]")) cl(null);
    });
    addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var o = document.querySelector("[data-nav-group].open");
      if (o) {
        cl(null);
        o.querySelector("button")!.focus();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    C();
    AK();
    TS();
    NB();
  });

  // ── 페이지 바뀔 때 움직임 (설계 16-15) ────────────────
  // 상단바·하단바는 그대로, 가운데(.site-main)의 덩어리만. "동작 줄이기"면 아무것도 안 함. JS가 꺼지면 숨김 자체가 없음

  /** 덩어리 = 카드·페이지 제목·아카이브 머리·이전/다음·목차·페이지 번호 (다른 덩어리 안에 든 것은 빼고). 없으면 main의 자식들 */
  function Q(): HTMLElement[] {
    var w = document.querySelector(".site-main");
    if (!w) return [];
    var S = ".card,.list-heading,.list-head,.archive-top,.post-nav,.toc,.pager,.empty,.tag-path";
    var r = ([] as HTMLElement[]).slice.call(w.querySelectorAll(S)).filter(function (el) {
      for (var q = el.parentElement; q && q !== w; q = q.parentElement) if (q.matches(S)) return false;
      return true;
    });
    return r.length ? r : ([] as HTMLElement[]).slice.call(w.children);
  }

  // 들어올 때: 덩어리마다 --i(0~6)를 달고 entering → CSS가 페이드인 + 아래에서 위로 (0.06초씩 늦게)
  document.addEventListener("DOMContentLoaded", function () {
    if (R) return;
    Q().forEach(function (el, i) {
      el.style.setProperty("--i", String(Math.min(i, 6)));
      el.classList.add("enter-block");
    });
    d.classList.add("entering");
    d.classList.remove("enter-pending");
    setTimeout(function () {
      d.classList.remove("entering");
    }, 1200);
  });

  // 나갈 때: 옮겨 갈 링크(U)를 누르면 leaving → 페이드아웃 + 아래로 → 끝나면 그 주소로
  document.addEventListener("click", function (e) {
    if (R || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = A(e), u = U(t);
    if (!u) return;
    F(t);
    var k = Q();
    if (!k.length) return;
    e.preventDefault();
    k.forEach(function (el, i) {
      el.style.setProperty("--i", String(Math.min(i, 6)));
    });
    d.classList.remove("entering");
    d.classList.add("leaving");
    setTimeout(function () {
      location.href = u!.href;
    }, 200 + Math.min(k.length - 1, 6) * 30);
  });

  // 뒤로 가기로 돌아오면(bfcache) leaving을 풂
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) {
      d.classList.remove("leaving", "enter-pending");
      L(false);
    }
  });
})();
