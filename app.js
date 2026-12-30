var __tunnel={setInnerHTML:function(e,h){e.innerHTML=h},setStyle:function(e,p,v){e.style[p]=v},setUrlProp:function(e,p,v){e[p]=v},setAttr:function(e,n,v){e.setAttribute(n,v)}};
(function () {
  "use strict";

  var STORAGE_KEY = "contas-e-gastos-html.v1";
  var state = {
    bills: [],
    expenses: [],
    incomes: {}
  };
  var storageOK = true;
  var selectedMonth = ymOf(new Date());
  var editingBillId = null,
    editingExpenseId = null;
  var confirmCallback = null;
  function $(id) {
    return document.getElementById(id);
  }
  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }
  function ymOf(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function daysInMonth(ym) {
    var p = ym.split("-");
    return new Date(+p[0], +p[1], 0).getDate();
  }
  function addMonths(ym, delta) {
    var p = ym.split("-"),
      d = new Date(+p[0], +p[1] - 1 + delta, 1);
    return ymOf(d);
  }
  function monthLabel(ym) {
    var p = ym.split("-"),
      d = new Date(+p[0], +p[1] - 1, 1);
    var s = d.toLocaleDateString("pt-BR", {
      month: "long",
      year: "numeric"
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function fmtDate(iso) {
    var p = iso.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }
  var brl = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
  function money(v) {
    return brl.format(v || 0);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }
  function parseAmount(v) {
    if (typeof v === "number") return v;
    var s = String(v).trim();
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    return parseFloat(s) || 0;
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove("show");
    }, 3200);
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && Array.isArray(data.bills) && Array.isArray(data.expenses)) {
          state = {
            bills: data.bills,
            expenses: data.expenses,
            incomes: data.incomes || {}
          };
        } else throw new Error("dados ilegiveis");
      }
      localStorage.setItem(STORAGE_KEY + ".test", "1");
      localStorage.removeItem(STORAGE_KEY + ".test");
    } catch (e) {
      storageOK = false;
    }
    $("storageWarn").classList.toggle("show", !storageOK);
  }
  function save() {
    if (!storageOK) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (window.aoSalvar) window.aoSalvar();
    } catch (e) {
      storageOK = false;
      $("storageWarn").classList.add("show");
    }
  }
  function billDueISO(bill, ym) {
    if (bill.recurring) {
      var day = Math.min(bill.day || 1, daysInMonth(ym));
      return ym + "-" + pad(day);
    }
    return bill.dueDate;
  }
  function occurrences(ym) {
    var out = [];
    state.bills.forEach(function (b) {
      var applies = b.recurring ? ym >= b.startMonth : b.dueDate && b.dueDate.slice(0, 7) === ym;
      if (!applies) return;
      var due = billDueISO(b, ym);
      var paid = !!(b.paidMonths && b.paidMonths[ym]);
      out.push({
        bill: b,
        ym: ym,
        due: due,
        day: +due.slice(8, 10),
        paid: paid,
        amount: +b.amount || 0
      });
    });
    out.sort(function (a, b) {
      return a.due < b.due ? -1 : a.due > b.due ? 1 : a.bill.name.localeCompare(b.bill.name);
    });
    return out;
  }
  function statusOf(occ) {
    if (occ.paid) return {
      key: "paid",
      label: "Paga"
    };
    var today = todayISO();
    if (occ.due < today) return {
      key: "overdue",
      label: "Atrasada"
    };
    if (occ.due === today) return {
      key: "soon",
      label: "Vence hoje"
    };
    var diff = Math.round((new Date(occ.due + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000);
    if (diff <= 7) return {
      key: "soon",
      label: diff === 1 ? "Vence amanhã" : "Vence em " + diff + " dias"
    };
    return {
      key: "pending",
      label: "Pendente"
    };
  }
  function monthExpenses(ym) {
    return state.expenses.filter(function (e) {
      return e.date && e.date.slice(0, 7) === ym;
    }).sort(function (a, b) {
      return a.date < b.date ? 1 : -1;
    });
  }
  function sum(list, fn) {
    return list.reduce(function (s, x) {
      return s + fn(x);
    }, 0);
  }
  function renderMonthBar() {
    $("monthTitle").textContent = monthLabel(selectedMonth);
    $("monthPicker").value = selectedMonth;
  }
  function renderAlerts() {
    var today = todayISO(),
      cur = ymOf(new Date());
    var items = [];
    faixa(state.bills.map(function(b){return b.recurring?b.startMonth:(b.dueDate||"").slice(0,7)}).filter(Boolean).sort()[0]||cur, addMonths(cur,1)).forEach(function (ym) {
      occurrences(ym).forEach(function (occ) {
        if (occ.paid) return;
        var diff = Math.round((new Date(occ.due + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000);
        if (diff < 0 || diff <= 7) items.push({
          occ: occ,
          diff: diff
        });
      });
    });
    items.sort(function (a, b) {
      return a.occ.due < b.occ.due ? -1 : 1;
    });
    var panel = $("alertsPanel");
    if (!items.length) {
      panel.hidden = true;
      __tunnel.setInnerHTML($("alertList"), "", "innerHTML");
      return;
    }
    panel.hidden = false;
    __tunnel.setInnerHTML($("alertList"), items.map(function (it) {
      var when, cls;
      if (it.diff < 0) {
        when = it.diff === -1 ? "Atrasada há 1 dia" : "Atrasada há " + -it.diff + " dias";
        cls = "overdue";
      } else if (it.diff === 0) {
        when = "Vence hoje";
        cls = "today";
      } else if (it.diff === 1) {
        when = "Vence amanhã";
        cls = "soon";
      } else {
        when = "Vence em " + it.diff + " dias";
        cls = "soon";
      }
      return "<li><span><b>" + esc(it.occ.bill.name) + "</b> · " + money(it.occ.amount) + " · vencimento " + fmtDate(it.occ.due) + "</span>" + "<span class='when " + cls + "'>" + when + "</span></li>";
    }).join("") + (false ? "<li><span>…e mais " + (items.length - 8) + " conta(s) precisando de atenção.</span></li>" : ""), "innerHTML");
  }
  function renderBills() {
    var occs = occurrences(selectedMonth);
    var total = sum(occs, function (o) {
      return o.amount;
    });
    var paid = sum(occs.filter(function (o) {
      return o.paid;
    }), function (o) {
      return o.amount;
    });
    $("statTotal").textContent = money(total);
    $("statPaid").textContent = money(paid);
    $("statPending").textContent = money(total - paid);
    __tunnel.setStyle($("paidProgress"), "width", (total > 0 ? Math.round(paid / total * 100) : 0) + "%");
    var q = $("billSearch").value.trim().toLowerCase();
    var visible = occs.filter(function (o) {
      return !q || o.bill.name.toLowerCase().indexOf(q) >= 0 || (o.bill.category || "").toLowerCase().indexOf(q) >= 0;
    });
    $("billEmpty").hidden = occs.length > 0;
    if (occs.length && !visible.length) {
      __tunnel.setInnerHTML($("billList"), "<div class='empty'><strong>Nada encontrado</strong>Nenhuma conta deste mês bate com a pesquisa.</div>", "innerHTML");
      return;
    }
    __tunnel.setInnerHTML($("billList"), visible.map(function (o) {
      var st = statusOf(o),
        b = o.bill;
      var meta = [b.category, b.payment].filter(Boolean).map(esc).join(" · ");
      return "<article class='row" + (o.paid ? " is-paid" : "") + (st.key === "overdue" ? " is-overdue" : st.key === "soon" ? " is-soon" : "") + "'>" + "<div class='daybadge'><b>" + pad(o.day) + "</b><small>dia</small></div>" + "<div class='row-main'><div class='name'>" + esc(b.name) + "</div>" + "<div class='meta'>" + (meta ? meta + "<br>" : "") + "<span class='chip st-" + st.key + "'>" + st.label + "</span> " + (b.recurring ? "<span class='chip rec'>↻ todo mês</span>" : "") + "</div></div>" + "<div class='row-side'><div class='amount'>" + money(o.amount) + "</div>" + "<div class='row-actions'>" + "<button class='btn btn-sm " + (o.paid ? "btn-paid" : "btn-pay") + "' type='button' data-action='toggle-pay' data-id='" + b.id + "'>" + (o.paid ? "✓ Paga" : "Pagar") + "</button>" + "<button class='icon-btn' type='button' data-action='edit-bill' data-id='" + b.id + "' aria-label='Editar " + esc(b.name) + "'>✎</button>" + "<button class='icon-btn' type='button' data-action='delete-bill' data-id='" + b.id + "' aria-label='Excluir " + esc(b.name) + "'>🗑</button>" + "</div></div></article>";
    }).join(""), "innerHTML");
  }
  function fillFilter(select, values, allLabel) {
    var current = select.value;
    var uniq = [];
    values.forEach(function (v) {
      if (v && uniq.indexOf(v) < 0) uniq.push(v);
    });
    uniq.sort();
    __tunnel.setInnerHTML(select, "<option value=''>" + allLabel + "</option>" + uniq.map(function (v) {
      return "<option value='" + esc(v) + "'>" + esc(v) + "</option>";
    }).join(""), "innerHTML");
    select.value = uniq.indexOf(current) >= 0 ? current : "";
  }
  function renderExpenses() {
    var all = monthExpenses(selectedMonth);
    fillFilter($("expFilterCat"), all.map(function (e) {
      return e.category;
    }), "Todas as categorias");
    fillFilter($("expFilterPay"), all.map(function (e) {
      return e.payment;
    }), "Todas as formas");
    var cat = $("expFilterCat").value,
      pay = $("expFilterPay").value;
    var visible = all.filter(function (e) {
      return (!cat || e.category === cat) && (!pay || e.payment === pay);
    });
    $("expTotal").textContent = money(sum(visible, function (e) {
      return +e.amount || 0;
    }));
    $("expCount").textContent = visible.length + (visible.length === 1 ? " gasto" : " gastos");
    $("expenseEmpty").hidden = all.length > 0;
    if (all.length && !visible.length) {
      __tunnel.setInnerHTML($("expenseList"), "<div class='empty'><strong>Nada com esse filtro</strong>Troque a categoria ou a forma de pagamento para ver os outros gastos.</div>", "innerHTML");
      return;
    }
    __tunnel.setInnerHTML($("expenseList"), visible.map(function (e) {
      var meta = [fmtDate(e.date), e.category, e.payment].filter(Boolean).map(esc).join(" · ");
      return "<article class='row'>" + "<div class='daybadge'><b>" + e.date.slice(8, 10) + "</b><small>dia</small></div>" + "<div class='row-main'><div class='name'>" + esc(e.desc) + "</div>" + "<div class='meta'>" + meta + (e.note ? "<br>" + esc(e.note) : "") + "</div></div>" + "<div class='row-side'><div class='amount'>" + money(+e.amount || 0) + "</div>" + "<div class='row-actions'>" + "<button class='icon-btn' type='button' data-action='edit-expense' data-id='" + e.id + "' aria-label='Editar " + esc(e.desc) + "'>✎</button>" + "<button class='icon-btn' type='button' data-action='delete-expense' data-id='" + e.id + "' aria-label='Excluir " + esc(e.desc) + "'>🗑</button>" + "</div></div></article>";
    }).join(""), "innerHTML");
  }
  function monthTotals(ym) {
    var occs = occurrences(ym),
      exps = monthExpenses(ym);
    var billsTotal = sum(occs, function (o) {
      return o.amount;
    });
    var billsPaid = sum(occs.filter(function (o) {
      return o.paid;
    }), function (o) {
      return o.amount;
    });
    var expTotal = sum(exps, function (e) {
      return +e.amount || 0;
    });
    var income = +state.incomes[ym] || 0;
    return {
      occs: occs,
      exps: exps,
      billsTotal: billsTotal,
      billsPaid: billsPaid,
      billsPending: billsTotal - billsPaid,
      expTotal: expTotal,
      income: income,
      balance: income - billsTotal - expTotal
    };
  }
  function renderSummary() {
    var t = monthTotals(selectedMonth);
    var input = $("incomeInput");
    if (document.activeElement !== input) input.value = t.income ? t.income : "";
    var balanceCls = t.balance >= 0 ? "green" : "red";
    var balanceLabel = t.income === 0 ? "Sobrou / faltou" : t.balance >= 0 ? "Vai sobrar" : "Vai faltar";
    var cards = [["Receita do mês", money(t.income), "neon"], ["Total de contas", money(t.billsTotal), ""], ["Contas já pagas", money(t.billsPaid), "green"], ["Contas pendentes", money(t.billsPending), "yellow"], ["Gastos avulsos", money(t.expTotal), ""], [balanceLabel, money(t.balance), balanceCls]];
    __tunnel.setInnerHTML($("summaryCards"), cards.map(function (c) {
      return "<div class='stat'><small>" + c[0] + "</small><strong class='" + c[2] + "'>" + c[1] + "</strong></div>";
    }).join(""), "innerHTML");
    var base = Math.max(t.income, t.billsTotal + t.expTotal, 1);
    var rows = [["Contas do mês", t.billsTotal], ["Gastos avulsos", t.expTotal]];
    if (t.income > 0) rows.push([t.balance >= 0 ? "Sobra" : "Falta cobrir", Math.abs(t.balance)]);
    __tunnel.setInnerHTML($("summaryBars"), rows.map(function (r) {
      var pct = Math.min(100, Math.round(r[1] / base * 100));
      return "<div class='bar-row'><span class='cat'>" + r[0] + "</span>" + "<span class='bar-track'><span class='bar-fill' style='display:block;width:" + pct + "%'></span></span>" + "<span class='val'>" + money(r[1]) + (t.income > 0 ? " · " + Math.round(r[1] / t.income * 100) + "% da receita" : "") + "</span></div>";
    }).join("") + (t.income === 0 ? "<p style='margin:10px 0 0'>Informe a receita acima para ver quanto sobra ou falta no fim do mês.</p>" : ""), "innerHTML");
  }
  function categoryTotals(ym) {
    var map = {};
    occurrences(ym).forEach(function (o) {
      var c = o.bill.category || "Contas";
      map[c] = (map[c] || 0) + o.amount;
    });
    monthExpenses(ym).forEach(function (e) {
      var c = e.category || "Gastos avulsos";
      map[c] = (map[c] || 0) + (+e.amount || 0);
    });
    return map;
  }
  function renderReport() {
    var t = monthTotals(selectedMonth);
    var prevYm = addMonths(selectedMonth, -1);
    var prev = monthTotals(prevYm);
    var grand = t.billsTotal + t.expTotal;
    var prevGrand = prev.billsTotal + prev.expTotal;
    $("reportTitle").textContent = "Relatório de " + monthLabel(selectedMonth).toLowerCase();
    $("reportIntro").textContent = grand === 0 ? "Ainda não há contas nem gastos neste mês. Cadastre suas contas e gastos que o relatório monta sozinho." : "Você comprometeu " + money(grand) + " neste mês: " + money(t.billsTotal) + " em contas e " + money(t.expTotal) + " em gastos avulsos." + (t.income > 0 ? " Com receita de " + money(t.income) + ", " + (t.balance >= 0 ? "sobram " + money(t.balance) + "." : "faltam " + money(-t.balance) + " para fechar o mês.") : "");
    var cats = categoryTotals(selectedMonth);
    var catList = Object.keys(cats).map(function (c) {
      return {
        cat: c,
        total: cats[c]
      };
    }).sort(function (a, b) {
      return b.total - a.total;
    });
    var maxCat = catList.length ? catList[0].total : 1;
    __tunnel.setInnerHTML($("reportChart"), catList.length ? catList.map(function (c) {
      var pct = Math.round(c.total / maxCat * 100);
      var share = grand > 0 ? Math.round(c.total / grand * 100) : 0;
      return "<div class='bar-row'><span class='cat'>" + esc(c.cat) + "</span>" + "<span class='bar-track'><span class='bar-fill' style='display:block;width:" + pct + "%'></span></span>" + "<span class='val'>" + money(c.total) + " · " + share + "%</span></div>";
    }).join("") : "<p>Nada para mostrar ainda neste mês.</p>", "innerHTML");
    var items = t.occs.map(function (o) {
      return {
        name: o.bill.name,
        amount: o.amount,
        kind: "conta"
      };
    }).concat(t.exps.map(function (e) {
      return {
        name: e.desc,
        amount: +e.amount || 0,
        kind: "gasto"
      };
    })).sort(function (a, b) {
      return b.amount - a.amount;
    }).slice(0, 5);
    __tunnel.setInnerHTML($("reportTop"), items.length ? items.map(function (i) {
      return "<li><span>" + esc(i.name) + " <span class='chip'>" + i.kind + "</span></span>" + "<span class='v'>" + money(i.amount) + "</span></li>";
    }).join("") : "<li><span>Nenhum gasto registrado.</span></li>", "innerHTML");
    var prevCats = categoryTotals(prevYm);
    var deltas = [];
    var seen = {};
    Object.keys(cats).concat(Object.keys(prevCats)).forEach(function (c) {
      if (seen[c]) return;
      seen[c] = true;
      var diff = (cats[c] || 0) - (prevCats[c] || 0);
      if (Math.abs(diff) >= 1) deltas.push({
        cat: c,
        diff: diff
      });
    });
    deltas.sort(function (a, b) {
      return Math.abs(b.diff) - Math.abs(a.diff);
    });
    var compareHtml = "";
    if (prevGrand === 0 && grand === 0) {
      compareHtml = "<li><span>Sem dados nos dois meses para comparar.</span></li>";
    } else {
      var totalDiff = grand - prevGrand;
      compareHtml = "<li><span>Total do mês</span><span class='v'>" + money(grand) + " " + (totalDiff === 0 ? "(igual ao mês anterior)" : "<span class='" + (totalDiff > 0 ? "delta-up" : "delta-down") + "'>" + (totalDiff > 0 ? "▲ +" : "▼ −") + money(Math.abs(totalDiff)).replace("R$ ", "R$ ") + "</span>") + "</span></li>" + deltas.slice(0, 5).map(function (d) {
        return "<li><span>" + esc(d.cat) + "</span><span class='" + (d.diff > 0 ? "delta-up" : "delta-down") + "'>" + (d.diff > 0 ? "gastou +" : "economizou ") + money(Math.abs(d.diff)) + "</span></li>";
      }).join("");
    }
    __tunnel.setInnerHTML($("reportCompare"), compareHtml, "innerHTML");
    var tips = [];
    if (grand > 0) {
      if (catList.length && catList[0].total / grand >= 0.35) {
        tips.push("<b>" + esc(catList[0].cat) + "</b> é seu maior peso: " + money(catList[0].total) + " (" + Math.round(catList[0].total / grand * 100) + "% de tudo). Cortar só 10% aí já libera " + "<span class='save'>" + money(catList[0].total * 0.10) + "/mês</span>.");
      }
      var subs = t.occs.filter(function (o) {
        return /assinatura/i.test(o.bill.category || "") || /assinatura/i.test(o.bill.name);
      });
      var subsTotal = sum(subs, function (o) {
        return o.amount;
      });
      if (subsTotal > 0) {
        tips.push("Você tem <b>" + subs.length + " assinatura(s)</b> somando " + money(subsTotal) + "/mês (" + money(subsTotal * 12) + "/ano). Revise uma por uma: a que você não usa toda semana é candidata a cancelar.");
      }
      var small = t.exps.filter(function (e) {
        return (+e.amount || 0) <= 30;
      });
      var smallTotal = sum(small, function (e) {
        return +e.amount || 0;
      });
      if (small.length >= 4 && smallTotal >= 60) {
        tips.push("Foram <b>" + small.length + " gastinhos de até R$ 30</b> que juntos somaram " + money(smallTotal) + ". Cortar metade deles economiza <span class='save'>" + money(smallTotal / 2) + "/mês</span> sem mudar sua rotina.");
      }
      deltas.filter(function (d) {
        return d.diff > 50;
      }).slice(0, 2).forEach(function (d) {
        tips.push("<b>" + esc(d.cat) + "</b> subiu " + money(d.diff) + " em relação ao mês anterior. Vale olhar o que entrou de novo aí antes que vire hábito.");
      });
      var overdue = t.occs.filter(function (o) {
        return statusOf(o).key === "overdue";
      });
      if (overdue.length) {
        tips.push("Há <b>" + overdue.length + " conta(s) atrasada(s)</b> somando " + money(sum(overdue, function (o) {
          return o.amount;
        })) + ". Pagar essas primeiro evita juros e multa — é o corte mais barato que existe.");
      }
      if (t.expTotal > t.billsTotal && t.expTotal > 0) {
        tips.push("Os <b>gastos avulsos</b> (" + money(t.expTotal) + ") passaram as contas fixas (" + money(t.billsTotal) + "). É no dia a dia que está o maior espaço para economizar.");
      }
      if (t.income > 0 && t.balance < 0) {
        tips.push("O mês fecha <b>no vermelho em " + money(-t.balance) + "</b>. Para equilibrar, " + "precisa cortar esse valor — comece pela maior categoria e pelos gastos avulsos.");
      }
      var goal = t.income > 0 ? t.income * 0.10 : grand * 0.10;
      tips.push("<b>Meta para o mês que vem:</b> guardar " + money(goal) + (t.income > 0 ? " (10% da sua receita)" : " (10% do que você gastou)") + ". Separe esse valor assim que o dinheiro entrar, antes de gastar.");
    }
    __tunnel.setInnerHTML($("reportTips"), tips.length ? tips.map(function (x) {
      return "<div class='tip'>" + x + "</div>";
    }).join("") : "<div class='tip'>Cadastre contas e gastos neste mês que eu analiso seus números e mostro onde dá pra cortar.</div>", "innerHTML");
  }
  function renderAll() {
    renderMonthBar();
    renderAlerts();
    renderBills();
    renderExpenses();
    renderSummary();
    renderReport();
  }
  document.querySelectorAll("nav.tabs button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("nav.tabs button").forEach(function (b) {
        b.classList.remove("active");
      });
      btn.classList.add("active");
      document.querySelectorAll(".view").forEach(function (v) {
        v.classList.remove("active");
      });
      $("view-" + btn.dataset.view).classList.add("active");
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  });
  function setMonth(ym) {
    selectedMonth = ym;
    renderAll();
  }
  $("btnPrevMonth").addEventListener("click", function () {
    setMonth(addMonths(selectedMonth, -1));
  });
  $("btnNextMonth").addEventListener("click", function () {
    setMonth(addMonths(selectedMonth, 1));
  });
  $("btnToday").addEventListener("click", function () {
    setMonth(ymOf(new Date()));
  });
  $("monthPicker").addEventListener("change", function () {
    if (this.value) setMonth(this.value);
  });
  $("billSearch").addEventListener("input", renderBills);
  $("expFilterCat").addEventListener("change", renderExpenses);
  $("expFilterPay").addEventListener("change", renderExpenses);
  function openOverlay(id) {
    $(id).classList.add("open");
    var first = $(id).querySelector("input,textarea,button.btn-danger");
    if (first) setTimeout(function () {
      first.focus();
    }, 60);
  }
  function closeOverlays() {
    document.querySelectorAll(".overlay").forEach(function (o) {
      o.classList.remove("open");
    });
  }
  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", closeOverlays);
  });
  document.querySelectorAll(".overlay").forEach(function (o) {
    o.addEventListener("click", function (e) {
      if (e.target === o) closeOverlays();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeOverlays();
  });
  function askConfirm(title, text, okLabel, cb) {
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = text;
    $("confirmOk").textContent = okLabel;
    confirmCallback = cb;
    openOverlay("confirmOverlay");
  }
  $("confirmCancel").addEventListener("click", closeOverlays);
  $("confirmOk").addEventListener("click", function () {
    closeOverlays();
    if (confirmCallback) confirmCallback();
    confirmCallback = null;
  });
  function formError(id, msg) {
    var el = $(id);
    el.textContent = msg || "";
    el.classList.toggle("show", !!msg);
  }
  function openBillForm(bill) {
    editingBillId = bill ? bill.id : null;
    $("billFormTitle").textContent = bill ? "Editar conta" : "Nova conta";
    formError("billError", "");
    $("billName").value = bill ? bill.name : "";
    $("billAmount").value = bill ? bill.amount : "";
    $("billCategory").value = bill ? bill.category || "" : "";
    $("billPayment").value = bill ? bill.payment || "" : "";
    $("billRecurring").checked = bill ? !!bill.recurring : false;
    if (bill && bill.recurring) {
      var day = Math.min(bill.day || 1, daysInMonth(bill.startMonth));
      $("billDate").value = bill.startMonth + "-" + pad(day);
    } else if (bill) {
      $("billDate").value = bill.dueDate;
    } else {
      var now = new Date();
      var base = selectedMonth === ymOf(now) ? todayISO() : selectedMonth + "-" + pad(Math.min(now.getDate(), daysInMonth(selectedMonth)));
      $("billDate").value = base;
    }
    openOverlay("billOverlay");
  }
  $("btnNewBill").addEventListener("click", function () {
    openBillForm(null);
  });
  $("billForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("billName").value.trim();
    var amount = parseAmount($("billAmount").value);
    var date = $("billDate").value;
    if (!name) return formError("billError", "Dê um nome para a conta (ex.: Aluguel).");
    if (!(amount > 0)) return formError("billError", "Informe um valor maior que zero.");
    if (!date) return formError("billError", "Escolha a data de vencimento.");
    var recurring = $("billRecurring").checked;
    var data = {
      name: name,
      amount: Math.round(amount * 100) / 100,
      category: $("billCategory").value.trim(),
      payment: $("billPayment").value.trim(),
      recurring: recurring,
      day: +date.slice(8, 10),
      startMonth: date.slice(0, 7),
      dueDate: date
    };
    if (editingBillId) {
      var bill = state.bills.filter(function (b) {
        return b.id === editingBillId;
      })[0];
      if (bill) {
        Object.assign(bill, data);
      }
      toast("Conta atualizada ✓");
    } else {
      data.id = uid();
      data.paidMonths = {};
      state.bills.push(data);
      toast(recurring ? "Conta recorrente criada — ela volta todo mês ✓" : "Conta criada ✓");
    }
    save();
    closeOverlays();
    renderAll();
  });
  function openExpenseForm(exp) {
    editingExpenseId = exp ? exp.id : null;
    $("expenseFormTitle").textContent = exp ? "Editar gasto" : "Novo gasto";
    formError("expenseError", "");
    $("expDesc").value = exp ? exp.desc : "";
    $("expAmount").value = exp ? exp.amount : "";
    $("expCategory").value = exp ? exp.category || "" : "";
    $("expPayment").value = exp ? exp.payment || "" : "";
    $("expNote").value = exp ? exp.note || "" : "";
    if (exp) $("expDate").value = exp.date;else {
      var now = new Date();
      $("expDate").value = selectedMonth === ymOf(now) ? todayISO() : selectedMonth + "-" + pad(Math.min(now.getDate(), daysInMonth(selectedMonth)));
    }
    openOverlay("expenseOverlay");
  }
  $("btnNewExpense").addEventListener("click", function () {
    openExpenseForm(null);
  });
  $("expenseForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var desc = $("expDesc").value.trim();
    var amount = parseAmount($("expAmount").value);
    var date = $("expDate").value;
    if (!desc) return formError("expenseError", "Descreva o gasto (ex.: Mercado).");
    if (!(amount > 0)) return formError("expenseError", "Informe um valor maior que zero.");
    if (!date) return formError("expenseError", "Escolha a data do gasto.");
    var data = {
      desc: desc,
      amount: Math.round(amount * 100) / 100,
      date: date,
      category: $("expCategory").value.trim(),
      payment: $("expPayment").value.trim(),
      note: $("expNote").value.trim()
    };
    if (editingExpenseId) {
      var exp = state.expenses.filter(function (x) {
        return x.id === editingExpenseId;
      })[0];
      if (exp) Object.assign(exp, data);
      toast("Gasto atualizado ✓");
    } else {
      data.id = uid();
      state.expenses.push(data);
      toast("Gasto registrado ✓");
    }
    save();
    closeOverlays();
    renderAll();
  });
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-action]");
    if (!btn) return;
    var id = btn.dataset.id,
      action = btn.dataset.action;
    if (action === "toggle-pay") {
      var bill = state.bills.filter(function (b) {
        return b.id === id;
      })[0];
      if (!bill) return;
      bill.paidMonths = bill.paidMonths || {};
      if (bill.paidMonths[selectedMonth]) {
        delete bill.paidMonths[selectedMonth];
        toast("“" + bill.name + "” voltou para pendente.");
      } else {
        bill.paidMonths[selectedMonth] = true;
        toast("“" + bill.name + "” marcada como paga ✓");
      }
      save();
      renderAll();
    } else if (action === "edit-bill") {
      openBillForm(state.bills.filter(function (b) {
        return b.id === id;
      })[0]);
    } else if (action === "delete-bill") {
      var b2 = state.bills.filter(function (b) {
        return b.id === id;
      })[0];
      if (!b2) return;
      askConfirm("Excluir conta", "Excluir “" + b2.name + "”?" + (b2.recurring ? " Como ela é recorrente, some de todos os meses, inclusive os já pagos." : ""), "Excluir", function () {
        state.bills = state.bills.filter(function (b) {
          return b.id !== id;
        });
        save();
        renderAll();
        toast("Conta excluída.");
      });
    } else if (action === "edit-expense") {
      openExpenseForm(state.expenses.filter(function (x) {
        return x.id === id;
      })[0]);
    } else if (action === "delete-expense") {
      var x2 = state.expenses.filter(function (x) {
        return x.id === id;
      })[0];
      if (!x2) return;
      askConfirm("Excluir gasto", "Excluir “" + x2.desc + "” de " + money(+x2.amount || 0) + "?", "Excluir", function () {
        state.expenses = state.expenses.filter(function (x) {
          return x.id !== id;
        });
        save();
        renderAll();
        toast("Gasto excluído.");
      });
    }
  });
  $("btnSaveIncome").addEventListener("click", function () {
    var v = parseAmount($("incomeInput").value);
    if (v > 0) state.incomes[selectedMonth] = Math.round(v * 100) / 100;else delete state.incomes[selectedMonth];
    save();
    renderSummary();
    renderReport();
    toast("Receita de " + monthLabel(selectedMonth).toLowerCase() + " salva ✓");
  });
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    __tunnel.setUrlProp(a, "href", url);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 4000);
  }
  function downloadAppHtml() {
    var a = document.createElement("a");
    a.href = "contas-e-gastos.html"; a.download = "contas-e-gastos.html";
    document.body.appendChild(a); a.click(); a.remove();
  }
  $("btnDownloadHtml").addEventListener("click", downloadAppHtml);
  $("btnDownloadHtmlTop").addEventListener("click", downloadAppHtml);
  $("btnExport").addEventListener("click", function () {
    var payload = {
      app: "contas-e-gastos-html",
      version: 1,
      exportedAt: new Date().toISOString(),
      bills: state.bills,
      expenses: state.expenses,
      incomes: state.incomes
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json"
    }), "backup-contas-e-gastos.json");
    toast("Backup exportado ✓ Guarde esse arquivo num lugar seguro.");
  });
  $("btnImport").addEventListener("click", function () {
    $("importFile").click();
  });
  $("importFile").addEventListener("change", function () {
    var file = this.files && this.files[0];
    this.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try {
        data = JSON.parse(String(reader.result));
      } catch (e) {
        toast("Esse arquivo não é um backup válido.");
        return;
      }
      if (!data || !Array.isArray(data.bills) || !Array.isArray(data.expenses)) {
        toast("Esse arquivo não é um backup válido.");
        return;
      }
      askConfirm("Importar backup", "O backup tem " + data.bills.length + " conta(s) e " + data.expenses.length + " gasto(s). Importar substitui os dados atuais (com a sincronização ligada, também na nuvem). Uma cópia de segurança será baixada antes. Continuar?", "Importar", function () {
        backupAutomatico("antes-de-importar");
        storageOK = true;
        state = {
          bills: data.bills,
          expenses: data.expenses,
          incomes: data.incomes || {}
        };
        save();
        renderAll();
        conferir(data);
        toast(storageOK ? "Backup importado ✓ Veja a conferência." : "NÃO foi possível salvar. Não feche o app.");
      });
    };
    reader.readAsText(file);
  });
  $("btnEraseAll").addEventListener("click", function () {
    askConfirm("Apagar todos os dados", "Isso apaga todas as contas, gastos e receitas (com a sincronização ligada, também na nuvem). Uma cópia de segurança será baixada antes. Continuar?", "Apagar tudo", function () {
      backupAutomatico("antes-de-apagar");
      state = {
        bills: [],
        expenses: [],
        incomes: {}
      };
      save();
      renderAll();
      toast("Tudo apagado. Começando do zero.");
    });
  });
  function faixa(a, b) { var r = []; for (var m = a; m <= b; m = addMonths(m, 1)) r.push(m); return r; }
  function lerSalvo() { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"bills":[],"expenses":[],"incomes":{}}'); }
  function backupAutomatico(motivo) {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    var nome = "backup-" + motivo + "-" + new Date().toISOString().replace(/[:.]/g, "-");
    try {
      localStorage.setItem(STORAGE_KEY + ".bak." + nome, raw);
      Object.keys(localStorage).filter(function (k) { return k.indexOf(STORAGE_KEY + ".bak.") === 0; })
        .sort(function (a, b) { return a.slice(-24) < b.slice(-24) ? 1 : -1; }).slice(5)
        .forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    var texto = raw;
    try { var d = JSON.parse(raw); texto = JSON.stringify({ app: "contas-e-gastos-html", version: 1, exportedAt: new Date().toISOString(), bills: d.bills, expenses: d.expenses, incomes: d.incomes || {} }, null, 2); } catch (e) {}
    downloadBlob(new Blob([texto], { type: "application/json" }), nome + ".json");
  }
  window.backupAutomatico = backupAutomatico;
  function totais(d) {
    var antes = state;
    state = { bills: d.bills, expenses: d.expenses, incomes: d.incomes || {} };
    var ms = Object.keys(state.incomes);
    state.bills.forEach(function (b) { var m = b.recurring ? b.startMonth : (b.dueDate || "").slice(0, 7); if (m) ms.push(m); });
    state.expenses.forEach(function (e) { if (e.date) ms.push(e.date.slice(0, 7)); });
    ms.push(ymOf(new Date())); ms.sort();
    var meses = {};
    faixa(ms[0], ms[ms.length - 1]).forEach(function (m) {
      var t = monthTotals(m);
      meses[m] = [t.billsTotal, t.billsPaid, t.billsPending, t.expTotal, t.income, t.balance].map(money);
    });
    var r = { n: [state.bills.length, state.expenses.length, Object.keys(state.incomes).length], meses: meses };
    state = antes;
    return r;
  }
  function estavel(v) {
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + estavel(v[k]); }).join(",") + "}";
    return JSON.stringify(v);
  }
  window.estavel = estavel;
  function conferir(arquivo) {
    var salvo = lerSalvo(), d = totais(salvo), a = arquivo ? totais(arquivo) : null;
    var nomes = ["Contas", "Gastos", "Receitas"];
    var h = "";
    if (a) {
      var igual = estavel([arquivo.bills, arquivo.expenses, arquivo.incomes || {}]) === estavel([salvo.bills, salvo.expenses, salvo.incomes]);
      h += "<p><b>" + (igual ? "✅ Todos os registros conferem, campo por campo." : "❌ Há diferença entre o arquivo e o que foi salvo.") + "</b></p>";
    }
    h += "<p>" + nomes.map(function (n, i) { return n + ": " + (a ? "antes " + a.n[i] + " · depois " : "") + d.n[i]; }).join("<br>") + "</p>";
    h += "<div style='overflow-x:auto'><table style='width:100%;border-collapse:collapse;white-space:nowrap;text-align:right'><tr><th>Mês</th><th></th><th>Contas</th><th>Pago</th><th>Pendente</th><th>Gastos</th><th>Receita</th><th>Saldo</th></tr>";
    Object.keys((a || d).meses).forEach(function (m) {
      var linha = function (rot, v) { return "<tr><td>" + m + "</td><td>" + rot + "</td>" + (v || []).map(function (x) { return "<td style='padding:4px 6px'>" + x + "</td>"; }).join("") + "</tr>"; };
      h += a ? linha("antes", a.meses[m]) + linha("depois", d.meses[m]) : linha("", d.meses[m]);
    });
    $("conferencia").innerHTML = h + "</table></div>";
    document.querySelector("[data-view=backup]").click();
    setTimeout(function () { $("conferencia").scrollIntoView(); }, 400);
  }
  $("btnConferir").addEventListener("click", function () { conferir(null); });
  window.receberDaNuvem = function (d) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
    state = d; renderAll();
  };

  load();
  renderAll();
})();