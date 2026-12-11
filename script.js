const SUPABASE_URL = 'https://ectrvieffyfkbsttliwj.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_aS4pis5Cve9JBPe7Nv-r1g_4XFZW8qe';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const el = (id) => document.getElementById(id);
let installPromptEvent;

const state = {
  usuarioAtual: null,
  cacheDias: [],
  modoAuth: 'login',
  activeView: 'lancamentos',
  activeReport: 'diario',
  reportMonth: 'all',
  reportYear: 'all',
  chartInstances: {},
  modoEdicao: false,
  registroEmEdicaoId: null,
};

function setupDate() {
  const hoje = new Date();
  const dataInput = el('data');
  dataInput.valueAsDate = hoje;
}

function updateAuthMode() {
  const loginTab = el('tab-login');
  const signupTab = el('tab-signup');
  const title = el('auth-title');
  const sub = el('auth-sub');
  const btn = el('btn-auth-submit');
  const msg = el('auth-msg');

  msg.textContent = '';

  if (state.modoAuth === 'login') {
    loginTab.classList.add('active');
    signupTab.classList.remove('active');
    title.textContent = '🔐 Entrar no Sistema';
    sub.textContent = 'Informe seu e-mail e senha para acessar seus dados na nuvem.';
    btn.textContent = 'Entrar';
    btn.classList.remove('signup');
    btn.classList.add('auth-btn');
  } else {
    signupTab.classList.add('active');
    loginTab.classList.remove('active');
    title.textContent = '📝 Criar Nova Conta';
    sub.textContent = 'Crie sua conta para guardar seus ganhos e relatórios na nuvem.';
    btn.textContent = 'Criar Conta';
    btn.classList.remove('auth-btn');
    btn.classList.add('signup');
  }
}

function mostrarAuth() {
  el('auth-screen').classList.remove('hidden');
  el('app-screen').classList.add('hidden');
}

function mostrarApp() {
  el('auth-screen').classList.add('hidden');
  el('app-screen').classList.remove('hidden');
  carregarConfigOrcamento();
  setActiveView('lancamentos');
  carregarDados();
}

function formatCurrency(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatPercent(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function toNumber(value) {
  return Number(value || 0);
}

function traduzirErro(mensagemOriginal) {
  if (!mensagemOriginal) {
    return 'Ocorreu um erro inesperado. Tente novamente.';
  }

  const msg = mensagemOriginal.toLowerCase();

  if (msg.includes('invalid login credentials')) return 'E-mail ou palavra-passe incorretos.';
  if (msg.includes('user already registered')) return 'Este e-mail já está registado. Alterne para a aba "Entrar".';
  if (msg.includes('password should be at least')) return 'A palavra-passe deve ter pelo menos 6 caracteres.';
  if (msg.includes('email not confirmed')) return 'E-mail ainda não confirmado. Verifique a sua caixa de entrada.';
  if (msg.includes('rate limit exceeded') || msg.includes('too many requests')) return 'Muitas tentativas. Aguarde alguns instantes.';
  if (msg.includes('invalid email')) return 'Por favor, insira um endereço de e-mail válido.';
  if (msg.includes('row-level security') || msg.includes('violates row-level security policy') || msg.includes('permission denied for table') || msg.includes('permission denied')) {
    return 'A tabela não permite esta operação. Configure as políticas de UPDATE/DELETE do Supabase para o usuário autenticado.';
  }

  return 'Erro: ' + mensagemOriginal;
}

async function checarSessao() {
  const { data: { session } } = await supabaseClient.auth.getSession();

  if (session) {
    state.usuarioAtual = session.user;
    mostrarApp();
  } else {
    mostrarAuth();
  }
}

async function executarAuth() {
  const email = el('email').value.trim();
  const password = el('password').value;
  const msg = el('auth-msg');

  if (!email || !password) {
    msg.style.color = '#ff8a8a';
    msg.textContent = 'Por favor, preencha o e-mail e a palavra-passe.';
    return;
  }

  msg.style.color = '#60a5fa';
  msg.textContent = 'A carregar...';

  if (state.modoAuth === 'login') {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

    if (error) {
      msg.style.color = '#ff8a8a';
      msg.textContent = traduzirErro(error.message);
      return;
    }

    state.usuarioAtual = data.user;
    mostrarApp();
    return;
  }

  const { error } = await supabaseClient.auth.signUp({ email, password });

  if (error) {
    msg.style.color = '#ff8a8a';
    msg.textContent = traduzirErro(error.message);
    return;
  }

  msg.style.color = '#4ade80';
  msg.textContent = 'Conta criada com sucesso! Já pode entrar com os seus dados.';
  state.modoAuth = 'login';
  updateAuthMode();
}

async function fazerLogout() {
  await supabaseClient.auth.signOut();
  state.usuarioAtual = null;
  mostrarAuth();
}

function calc() {
  const bruto = Number.parseFloat(el('bruto').value) || 0;
  const km = Number.parseFloat(el('km').value) || 0;
  const comb = Number.parseFloat(el('comb').value) || 0;
  const alim = Number.parseFloat(el('alim').value) || 0;
  const outros = Number.parseFloat(el('outros').value) || 0;
  const bonus = Number.parseFloat(el('bonus').value) || 0;

  const totalBruto = bruto + bonus;
  const gasto = comb + alim + outros;
  const liquido = totalBruto - gasto;
  const brutoKm = km > 0 ? totalBruto / km : 0;
  const liquidoKm = km > 0 ? liquido / km : 0;

  el('m_bruto_km').textContent = formatCurrency(brutoKm);
  el('m_liquido').textContent = formatCurrency(liquido);
  el('m_liquido_km').textContent = formatCurrency(liquidoKm);
  el('m_gasto').textContent = formatCurrency(gasto);

  return {
    bruto: totalBruto,
    km,
    comb,
    alim,
    outros,
    bonus,
    gasto,
    liquido,
    brutoKm,
    liquidoKm,
  };
}

async function salvar() {
  if (!state.usuarioAtual?.id) {
    alert('Sessão expirada. Faça login novamente.');
    mostrarAuth();
    return;
  }

  const dados = calc();

  if (!dados.bruto) {
    alert('Informe o valor bruto.');
    return;
  }

  const dataVal = el('data').value || new Date().toISOString().slice(0, 10);

  if (state.modoEdicao) {
    let request = supabaseClient
      .from('controle_dias')
      .update({
        data: dataVal,
        bruto: dados.bruto,
        km: dados.km,
        comb: dados.comb,
        alim: dados.alim,
        outros: dados.outros,
        bonus: dados.bonus,
        gasto: dados.gasto,
        liquido: dados.liquido,
        bruto_km: dados.brutoKm,
        liquido_km: dados.liquidoKm,
      })
      .eq('user_id', state.usuarioAtual.id);

    request = state.registroEmEdicaoId
      ? request.eq('id', state.registroEmEdicaoId)
      : request.eq('data', dataVal);

    const { data: atualizados, error } = await request.select('*');

    if (error) {
      alert('Erro ao atualizar os dados: ' + traduzirErro(error.message));
      return;
    }

    if (!atualizados?.length) {
      alert('O lançamento não foi encontrado ou não pode ser atualizado. Atualize o histórico e tente novamente.');
      await carregarDados();
      return;
    }
  } else {
    const { error } = await supabaseClient
      .from('controle_dias')
      .insert([
        {
          user_id: state.usuarioAtual.id,
          data: dataVal,
          bruto: dados.bruto,
          km: dados.km,
          comb: dados.comb,
          alim: dados.alim,
          outros: dados.outros,
          bonus: dados.bonus,
          gasto: dados.gasto,
          liquido: dados.liquido,
          bruto_km: dados.brutoKm,
          liquido_km: dados.liquidoKm,
        },
      ]);

    if (error) {
      alert('Erro ao guardar os dados: ' + traduzirErro(error.message));
      return;
    }
  }

  ['bruto', 'km', 'comb', 'alim', 'outros', 'bonus'].forEach((campo) => {
    el(campo).value = '';
  });

  state.modoEdicao = false;
  state.registroEmEdicaoId = null;
  el('btn-salvar').textContent = 'Salvar dia';
  el('btn-cancelar-edicao').classList.add('hidden');
  calc();
  carregarDados();
}

async function carregarDados() {
  const { data, error } = await supabaseClient
    .from('controle_dias')
    .select('*')
    .eq('user_id', state.usuarioAtual.id)
    .order('data', { ascending: false });

  if (error) {
    console.error('Erro ao carregar dados:', error);
    return;
  }

  state.cacheDias = data || [];
  renderTabela();
  renderDashboard();
}

function renderTabela() {
  const tbody = el('tbody');
  tbody.innerHTML = '';

  let totalLiquido = 0;
  let totalKm = 0;

  state.cacheDias.forEach((dia) => {
    totalLiquido += Number(dia.liquido);
    totalKm += Number(dia.km);

    const tr = document.createElement('tr');
    const dataFmt = dia.data.split('-').reverse().join('/');

    const dataCell = document.createElement('td');
    dataCell.innerHTML = `${dataFmt.slice(0, 5)}<br><span class="small">${dia.km}km</span>`;
    tr.appendChild(dataCell);

    [
      { value: `R$ ${Number(dia.bruto).toFixed(0)}` },
      { value: `R$ ${Number(dia.liquido).toFixed(0)}`, className: 'text-green' },
      { value: `R$ ${Number(dia.liquido_km).toFixed(2)}` },
    ].forEach(({ value, className }) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (className) cell.classList.add(className);
      tr.appendChild(cell);
    });

    const actionsCell = document.createElement('td');
    actionsCell.classList.add('history-actions');
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'history-action edit';
    editButton.dataset.action = 'edit';
    editButton.textContent = 'Editar';
    editButton.setAttribute('aria-label', `Editar lançamento de ${dataFmt}`);
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'history-action delete';
    deleteButton.dataset.action = 'delete';
    deleteButton.textContent = 'Excluir';
    deleteButton.setAttribute('aria-label', `Excluir lançamento de ${dataFmt}`);
    [editButton, deleteButton].forEach((button) => {
      button.dataset.date = dia.data;
      if (dia.id !== undefined && dia.id !== null) button.dataset.recordId = dia.id;
      actionsCell.appendChild(button);
    });
    tr.appendChild(actionsCell);

    tbody.appendChild(tr);
  });

  el('totalAcum').textContent = state.cacheDias.length
    ? `Total líq R$ ${totalLiquido.toFixed(0)} em ${totalKm}km`
    : '';
}

function exportar() {
  if (!state.cacheDias.length) {
    alert('Nenhum dado para exportar.');
    return;
  }

  let texto = '*Controle Diário*\n\n';

  state.cacheDias.forEach((dia) => {
    texto += `📅 ${dia.data} - Bruto R$${dia.bruto} | Comb R$${dia.comb} | Alim R$${dia.alim} | Outros R$${dia.outros} | Gasto R$${dia.gasto} | Líq R$${Number(dia.liquido).toFixed(2)} | ${dia.km}km | R$/km R$${Number(dia.liquido_km).toFixed(2)}\n`;
  });

  const totalLiq = state.cacheDias.reduce((acumulado, dia) => acumulado + Number(dia.liquido), 0);
  texto += `\n💰 Total líquido: R$ ${totalLiq.toFixed(2)}`;

  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
}

function normalizarDias(dias) {
  return (dias || []).map((dia) => ({
    ...dia,
    bruto: toNumber(dia.bruto),
    bonus: toNumber(dia.bonus),
    comb: toNumber(dia.comb),
    alim: toNumber(dia.alim),
    outros: toNumber(dia.outros),
    km: toNumber(dia.km),
    liquido: toNumber(dia.liquido),
    gasto: toNumber(dia.gasto),
    liquido_km: toNumber(dia.liquido_km),
    bruto_km: toNumber(dia.bruto_km),
    data: dia.data || new Date().toISOString().slice(0, 10),
  }));
}

function popularFormularioDoDia(dia) {
  el('data').value = dia.data;
  el('bruto').value = dia.bruto || 0;
  el('km').value = dia.km || 0;
  el('comb').value = dia.comb || 0;
  el('alim').value = dia.alim || 0;
  el('outros').value = dia.outros || 0;
  el('bonus').value = dia.bonus || 0;
  calc();
}

function prepararModoEdicao(dataSelecionada, registroSelecionado = null) {
  const registro = registroSelecionado || state.cacheDias.find((dia) => dia.data === dataSelecionada);
  const btnSalvar = el('btn-salvar');

  if (registro) {
    state.modoEdicao = true;
    state.registroEmEdicaoId = registro.id ?? null;
    btnSalvar.textContent = 'Atualizar dia';
    el('btn-cancelar-edicao').classList.remove('hidden');
    popularFormularioDoDia(registro);
    return;
  }

  if (state.modoEdicao) {
    ['bruto', 'km', 'comb', 'alim', 'outros', 'bonus'].forEach((campo) => {
      el(campo).value = '';
    });
    calc();
  }
  state.modoEdicao = false;
  state.registroEmEdicaoId = null;
  btnSalvar.textContent = 'Salvar dia';
  el('btn-cancelar-edicao').classList.add('hidden');
}

function cancelarEdicao() {
  state.modoEdicao = false;
  state.registroEmEdicaoId = null;
  ['bruto', 'km', 'comb', 'alim', 'outros', 'bonus'].forEach((campo) => {
    el(campo).value = '';
  });
  setupDate();
  el('btn-salvar').textContent = 'Salvar dia';
  el('btn-cancelar-edicao').classList.add('hidden');
  calc();
}

async function excluirDia(registro) {
  if (!state.usuarioAtual?.id) {
    alert('Sessão expirada. Faça login novamente.');
    mostrarAuth();
    return;
  }

  const dataFmt = registro.data.split('-').reverse().join('/');
  if (!window.confirm(`Excluir permanentemente o lançamento de ${dataFmt}?`)) return;

  let request = supabaseClient
    .from('controle_dias')
    .delete()
    .eq('user_id', state.usuarioAtual.id);

  request = registro.id !== undefined && registro.id !== null
    ? request.eq('id', registro.id)
    : request.eq('data', registro.data);

  const { data: excluidos, error } = await request.select('*');
  if (error) {
    alert('Erro ao excluir o lançamento: ' + traduzirErro(error.message));
    return;
  }

  if (!excluidos?.length) {
    alert('O lançamento não foi encontrado ou não pode ser excluído. Atualize o histórico e tente novamente.');
    await carregarDados();
    return;
  }

  if (state.modoEdicao && (registro.id != null
    ? String(state.registroEmEdicaoId) === String(registro.id)
    : el('data').value === registro.data)) {
    cancelarEdicao();
  }
  await carregarDados();
}

function tratarSelecaoData() {
  const dataSelecionada = el('data').value;
  if (!dataSelecionada) return;
  prepararModoEdicao(dataSelecionada);
}

function getStartOfWeek(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diff);
  return monday;
}

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLabelPeriodo(dataKey, periodo) {
  if (periodo === 'diario') {
    const date = new Date(`${dataKey}T00:00:00`);
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  if (periodo === 'semanal') {
    const date = new Date(`${dataKey}T00:00:00`);
    return `Sem. ${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
  }

  if (periodo === 'mensal') {
    const [year, month] = dataKey.split('-');
    const date = new Date(Number(year), Number(month) - 1, 1);
    return date.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
  }

  return dataKey;
}

function agruparPorPeriodo(dias, periodo, filtros = { mes: 'all', ano: 'all' }) {
  const agrupado = new Map();

  dias.forEach((dia) => {
    let key = '';

    if (periodo === 'diario') {
      key = dia.data;
    } else if (periodo === 'semanal') {
      const inicio = getStartOfWeek(dia.data);
      key = formatDateKey(inicio);
    } else if (periodo === 'mensal') {
      key = dia.data.slice(0, 7);
    } else {
      key = dia.data.slice(0, 4);
    }

    if (!agrupado.has(key)) {
      agrupado.set(key, {
        periodo: key,
        label: getLabelPeriodo(key, periodo),
        bruto: 0,
        comb: 0,
        alim: 0,
        outros: 0,
        km: 0,
        liquido: 0,
        totalGasto: 0,
      });
    }

    const atual = agrupado.get(key);
    atual.bruto += dia.bruto;
    atual.comb += dia.comb;
    atual.alim += dia.alim;
    atual.outros += dia.outros;
    atual.km += dia.km;
    atual.liquido += dia.liquido;
    atual.totalGasto += dia.gasto;
    agrupado.set(key, atual);
  });

  const periodosOrdenados = Array.from(agrupado.values())
    .sort((a, b) => a.periodo.localeCompare(b.periodo));

  if (periodo !== 'diario' || !periodosOrdenados.length) {
    return periodosOrdenados;
  }

  const diasPorData = new Map(periodosOrdenados.map((item) => [item.periodo, item]));
  const primeiroDia = new Date(`${periodosOrdenados[0].periodo}T00:00:00`);
  const ultimoDia = new Date(`${periodosOrdenados[periodosOrdenados.length - 1].periodo}T00:00:00`);
  const resultado = [];

  for (const data = new Date(primeiroDia); data <= ultimoDia; data.setDate(data.getDate() + 1)) {
    const key = formatDateKey(data);
    const mes = key.slice(5, 7);
    const ano = key.slice(0, 4);
    if ((filtros.mes !== 'all' && mes !== filtros.mes)
      || (filtros.ano !== 'all' && ano !== filtros.ano)) {
      continue;
    }

    resultado.push(diasPorData.get(key) || {
      periodo: key,
      label: getLabelPeriodo(key, periodo),
      bruto: 0,
      comb: 0,
      alim: 0,
      outros: 0,
      km: 0,
      liquido: 0,
      totalGasto: 0,
    });
  }

  return resultado;
}

function calcularKpis(periodos) {
  const totalFaturamento = periodos.reduce((sum, item) => sum + item.bruto, 0);
  const totalLiquido = periodos.reduce((sum, item) => sum + item.liquido, 0);
  const totalKm = periodos.reduce((sum, item) => sum + item.km, 0);
  const totalGasto = periodos.reduce((sum, item) => sum + item.comb + item.alim + item.outros, 0);
  const margem = totalFaturamento > 0 ? (totalLiquido / totalFaturamento) * 100 : 0;
  const eficiencia = totalKm > 0 ? totalLiquido / totalKm : 0;

  return {
    faturamento: totalFaturamento,
    liquido: totalLiquido,
    km: totalKm,
    gasto: totalGasto,
    margem,
    eficiencia,
  };
}

function getComparacao(periodos, periodoAtual) {
  if (!Array.isArray(periodos) || !periodos.length) {
    return 'Sem dados reais para comparar.';
  }

  if (periodos.length < 2) {
    return 'Só existe um período com dados reais no momento.';
  }

  const atual = periodos[periodos.length - 1];
  const anterior = periodos[periodos.length - 2];
  const atualLiquido = Number(atual?.liquido) || 0;
  const anteriorLiquido = Number(anterior?.liquido) || 0;

  if (anteriorLiquido === 0) {
    return 'Primeiro período com dados reais em análise.';
  }

  const delta = ((atualLiquido - anteriorLiquido) / anteriorLiquido) * 100;
  const sinal = delta >= 0 ? 'mais' : 'menos';
  return `Você lucrou ${Math.abs(delta).toFixed(1)}% ${sinal} que no período anterior.`;
}

function getFilteredDias(dias) {
  return dias.filter((dia) => {
    const mes = dia.data.slice(5, 7);
    const ano = dia.data.slice(0, 4);

    const matchMonth = state.reportMonth === 'all' || mes === state.reportMonth;
    const matchYear = state.reportYear === 'all' || ano === state.reportYear;

    return matchMonth && matchYear;
  });
}

function populateReportFilters(dias) {
  const meses = Array.from(new Set(dias.map((dia) => dia.data.slice(5, 7)))).sort();
  const anos = Array.from(new Set(dias.map((dia) => dia.data.slice(0, 4)))).sort();

  const monthSelect = el('report-month-filter');
  const yearSelect = el('report-year-filter');

  const monthOptions = ['<option value="all">Todos</option>']
    .concat(meses.map((mes) => `<option value="${mes}">${Number(mes)} </option>`));

  const yearOptions = ['<option value="all">Todos</option>']
    .concat(anos.map((ano) => `<option value="${ano}">${ano}</option>`));

  monthSelect.innerHTML = monthOptions.join('');
  yearSelect.innerHTML = yearOptions.join('');

  if (meses.includes(state.reportMonth)) {
    monthSelect.value = state.reportMonth;
  } else {
    monthSelect.value = 'all';
    state.reportMonth = 'all';
  }

  if (anos.includes(state.reportYear)) {
    yearSelect.value = state.reportYear;
  } else {
    yearSelect.value = 'all';
    state.reportYear = 'all';
  }
}

function clearDashboardState(message = 'Nenhum dado para relatório.') {
  Object.values(state.chartInstances).forEach((chart) => chart.destroy());
  state.chartInstances = {};
  el('report-kpis').innerHTML = '';
  el('report-table-body').innerHTML = '';
  el('report-summary').textContent = message;
}

function renderDashboard() {
  if (!state.usuarioAtual?.id) {
    clearDashboardState('Sessão encerrada. Faça login para ver relatórios reais.');
    return;
  }

  const dias = normalizarDias(state.cacheDias).filter((dia) => dia && dia.data);
  if (!dias.length) {
    clearDashboardState('Sem dados reais para relatório. Cadastre pelo menos um lançamento.');
    return;
  }

  populateReportFilters(dias);

  const dadosFiltrados = getFilteredDias(dias);
  if (!dadosFiltrados.length) {
    clearDashboardState('Nenhum dado real para o filtro atual.');
    return;
  }

  const dados = agruparPorPeriodo(dadosFiltrados, state.activeReport, {
    mes: state.reportMonth,
    ano: state.reportYear,
  });
  const kpis = calcularKpis(dados);
  const periodosAtivos = dados.filter((item) => (
    item.bruto + item.liquido + item.totalGasto + item.km !== 0
  ));
  const primeiroDia = dadosFiltrados.reduce((menor, dia) => dia.data < menor ? dia.data : menor, dadosFiltrados[0].data);
  const ultimoDia = dadosFiltrados.reduce((maior, dia) => dia.data > maior ? dia.data : maior, dadosFiltrados[0].data);
  const intervalo = primeiroDia === ultimoDia
    ? primeiroDia.split('-').reverse().join('/')
    : `${primeiroDia.split('-').reverse().join('/')} a ${ultimoDia.split('-').reverse().join('/')}`;

  el('report-kpis').innerHTML = `
    <div class="kpi-card">
      <span class="label">Faturamento bruto</span>
      <span class="value">${formatCurrency(kpis.faturamento)}</span>
      <span class="trend">Total do período</span>
    </div>
    <div class="kpi-card">
      <span class="label">Lucro líquido</span>
      <span class="value">${formatCurrency(kpis.liquido)}</span>
      <span class="trend">${getComparacao(periodosAtivos, state.activeReport)}</span>
    </div>
    <div class="kpi-card">
      <span class="label">Eficiência por KM</span>
      <span class="value">${formatCurrency(kpis.eficiencia)}</span>
      <span class="trend">Lucro ÷ KM</span>
    </div>
    <div class="kpi-card">
      <span class="label">Custo operacional</span>
      <span class="value">${formatCurrency(kpis.gasto)}</span>
      <span class="trend">Combustível + Alimentação + Outros</span>
    </div>
    <div class="kpi-card">
      <span class="label">Quilometragem</span>
      <span class="value">${Number(kpis.km).toLocaleString('pt-BR')} km</span>
      <span class="trend">Total rodado</span>
    </div>
    <div class="kpi-card">
      <span class="label">Margem</span>
      <span class="value">${formatPercent(kpis.margem)}</span>
      <span class="trend">Lucro ÷ faturamento</span>
    </div>
  `;

  const trendLabels = dados.map((item) => item.label);
  const lucroSeries = dados.map((item) => item.liquido);
  const rkmSeries = dados.map((item) => (item.km > 0 ? item.liquido / item.km : 0));

  renderChart('chart-lucro', {
    type: 'bar',
    labels: trendLabels,
    datasets: [{
      label: 'Lucro líquido',
      data: lucroSeries,
      backgroundColor: lucroSeries.map((valor) => valor >= 0 ? '#4ade80' : '#fbbf24'),
      borderRadius: 6,
    }],
    title: 'Lucro líquido por período',
  });

  renderChart('chart-lucro-linha', {
    type: 'line',
    labels: trendLabels,
    datasets: [
      {
        label: 'Faturamento',
        data: dados.map((item) => item.bruto),
        borderColor: '#60a5fa',
        backgroundColor: 'rgba(96, 165, 250, 0.12)',
        tension: 0.3,
        fill: false,
        pointBackgroundColor: '#60a5fa',
      },
      {
        label: 'Lucro líquido',
        data: lucroSeries,
        borderColor: '#34d399',
        backgroundColor: 'rgba(52, 211, 153, 0.12)',
        tension: 0.3,
        fill: false,
        pointBackgroundColor: '#34d399',
      },
    ],
    title: 'Evolução do faturamento e do lucro',
  });

  renderChart('chart-rkm', {
    type: 'line',
    labels: trendLabels,
    datasets: [{
      label: 'R$/km líquido',
      data: rkmSeries,
      borderColor: '#60a5fa',
      backgroundColor: 'rgba(96, 165, 250, 0.2)',
      tension: 0.35,
      fill: false,
      pointBackgroundColor: '#60a5fa',
    }],
    title: 'Evolução do R$/km líquido',
  });

  renderChart('chart-custos', {
    type: 'doughnut',
    labels: ['Combustível', 'Alimentação', 'Outros'],
    datasets: [{
      data: [
        dados.reduce((sum, item) => sum + item.comb, 0),
        dados.reduce((sum, item) => sum + item.alim, 0),
        dados.reduce((sum, item) => sum + item.outros, 0),
      ],
      backgroundColor: ['#60a5fa', '#fbbf24', '#fb923c'],
    }],
    title: 'Composição dos custos',
  });

  const tabela = periodosAtivos.map((item) => `
    <tr>
      <td>${item.label}</td>
      <td>${formatCurrency(item.bruto)}</td>
      <td>${formatCurrency(item.liquido)}</td>
      <td>${formatCurrency(item.km > 0 ? item.liquido / item.km : 0)}</td>
    </tr>
  `).join('');

  el('report-table-body').innerHTML = tabela;
  el('report-summary').textContent = `${intervalo} • ${dadosFiltrados.length} ${dadosFiltrados.length === 1 ? 'dia com lançamento' : 'dias com lançamento'}`;
}

function renderChart(canvasId, config) {
  const canvas = el(canvasId);
  if (!canvas) return;

  if (state.chartInstances[canvasId]) {
    state.chartInstances[canvasId].destroy();
  }

  state.chartInstances[canvasId] = new Chart(canvas, {
    type: config.type,
    data: {
      labels: config.labels,
      datasets: config.datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: {
            color: '#e8e8e8',
          },
        },
        title: {
          display: !!config.title,
          text: config.title,
          color: '#e8e8e8',
          font: { size: 14 },
        },
        tooltip: {
          callbacks: {
            label(context) {
              const label = context.dataset.label ? `${context.dataset.label}: ` : '';
              return `${label}${formatCurrency(context.parsed.y ?? context.parsed)}`;
            },
          },
        },
      },
      scales: config.type === 'bar' || config.type === 'line'
        ? {
            x: {
              ticks: { color: '#9aa0a6' },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
            y: {
              ticks: { color: '#9aa0a6' },
              grid: { color: 'rgba(255,255,255,0.05)' },
            },
          }
        : undefined,
    },
  });
}

// ---- Orçamento de viagem particular ----
// Configurações são do motorista logado, nunca valores fixos do produto.
// Nesta fase elas ficam em localStorage, chaveadas pelo id do usuário do
// Supabase, para não exigir uma nova tabela. KM e tempo são buscados
// automaticamente pela rota (buscarRotaViagem) e continuam editáveis.
// Com o Google configurado no backend, pedágio ida+volta também vem
// automático (estimativa editável); valor adicional continua manual.
// Nada disso muda a fórmula.
const ORCAMENTO_CONFIG_PADRAO = {
  carroSemana: 935,
  kmSemana: 1500,
  consumoKmLitro: 10,
  precoCombustivel: 3.7,
  valorMinuto: 0.5,
};

const ORCAMENTO_CAMPOS_CONFIG = {
  carroSemana: 'cfg-carro-semana',
  kmSemana: 'cfg-km-semana',
  consumoKmLitro: 'cfg-consumo',
  precoCombustivel: 'cfg-combustivel-preco',
  valorMinuto: 'cfg-valor-minuto',
};

function numeroNaoNegativo(value) {
  const numero = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

function calcularOrcamentoValores(valores = {}) {
  const km = numeroNaoNegativo(valores.km);
  const tempoMin = numeroNaoNegativo(valores.tempoMin);
  const pedagios = numeroNaoNegativo(valores.pedagios);
  const adicional = numeroNaoNegativo(valores.adicional);
  const carroSemana = numeroNaoNegativo(valores.carroSemana);
  const kmSemana = numeroNaoNegativo(valores.kmSemana);
  const consumoKmLitro = numeroNaoNegativo(valores.consumoKmLitro);
  const precoCombustivel = numeroNaoNegativo(valores.precoCombustivel);
  const valorMinuto = numeroNaoNegativo(valores.valorMinuto);

  // Custo do km do carro é sem combustível. Combustível entra separado,
  // porque o preço do litro varia por posto, promoção e dia.
  // Custos por km são arredondados para centavos, do mesmo jeito que são
  // exibidos na tela. Ex.: 935 / 1500 = R$ 0,62/km e 3,70 / 10 = R$ 0,37/km.
  const arredondarCentavos = (valor) => Math.round(valor * 100) / 100;
  const custoCarroKm = kmSemana > 0 ? arredondarCentavos(carroSemana / kmSemana) : 0;
  const custoCombustivelKm =
    consumoKmLitro > 0 ? arredondarCentavos(precoCombustivel / consumoKmLitro) : 0;
  const custoTotalKm = custoCarroKm + custoCombustivelKm;

  const valorKm = km * custoTotalKm;
  const valorTempo = tempoMin * valorMinuto;
  const precoFinal = valorKm + valorTempo + pedagios + adicional;
  const precoKm = km > 0 ? precoFinal / km : 0;

  return {
    km,
    tempoMin,
    pedagios,
    adicional,
    custoCarroKm,
    custoCombustivelKm,
    custoTotalKm,
    valorKm,
    valorTempo,
    precoFinal,
    precoKm,
  };
}

function chaveConfigOrcamento() {
  const usuarioId = state.usuarioAtual?.id || 'sem-login';
  return `controle-orcamento-config:${usuarioId}`;
}

function lerConfigOrcamentoSalva() {
  try {
    const salva = JSON.parse(localStorage.getItem(chaveConfigOrcamento()) || 'null');
    if (!salva || typeof salva !== 'object') return { ...ORCAMENTO_CONFIG_PADRAO };
    return {
      carroSemana: numeroNaoNegativo(salva.carroSemana) || ORCAMENTO_CONFIG_PADRAO.carroSemana,
      kmSemana: numeroNaoNegativo(salva.kmSemana) || ORCAMENTO_CONFIG_PADRAO.kmSemana,
      consumoKmLitro:
        numeroNaoNegativo(salva.consumoKmLitro) || ORCAMENTO_CONFIG_PADRAO.consumoKmLitro,
      precoCombustivel: numeroNaoNegativo(salva.precoCombustivel),
      valorMinuto: numeroNaoNegativo(salva.valorMinuto),
    };
  } catch (error) {
    return { ...ORCAMENTO_CONFIG_PADRAO };
  }
}

function preencherConfigOrcamento(config) {
  Object.entries(ORCAMENTO_CAMPOS_CONFIG).forEach(([campo, id]) => {
    if (el(id)) el(id).value = config[campo];
  });
}

function lerConfigOrcamentoDaTela() {
  const config = {};
  Object.entries(ORCAMENTO_CAMPOS_CONFIG).forEach(([campo, id]) => {
    config[campo] = numeroNaoNegativo(el(id)?.value);
  });
  return config;
}

function salvarConfigOrcamento(config) {
  try {
    localStorage.setItem(chaveConfigOrcamento(), JSON.stringify(config));
  } catch (error) {
    // Sem armazenamento disponível o orçamento continua calculando na tela.
  }
}

function carregarConfigOrcamento() {
  preencherConfigOrcamento(lerConfigOrcamentoSalva());
  atualizarOrcamento(false);
}

function formatarNumero(valor, casas = 1) {
  return Number(valor || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

function montarTextoClienteOrcamento(resultado) {
  const inicio = el('orc-inicio')?.value.trim();
  const destino = el('orc-destino')?.value.trim();
  const partes = [];

  if (inicio && destino) {
    partes.push(`Olá! Viagem ${inicio} - ${destino}`);
  } else if (destino) {
    partes.push(`Olá! Viagem para ${destino}`);
  } else if (inicio) {
    partes.push(`Olá! Viagem saindo de ${inicio}`);
  } else {
    partes.push('Olá! Segue o valor da viagem');
  }

  if (resultado.km > 0) {
    partes[0] += `, ${formatarNumero(resultado.km)} km`;
  }
  partes[0] += `, ${formatCurrency(resultado.precoFinal)}.`;

  const extras = resultado.pedagios + resultado.adicional;
  if (extras > 0) {
    partes.push(
      `Já inclui pedágios e valor adicional de ${formatCurrency(extras)}, sem cobrança extra depois.`,
    );
  }

  return partes.join(' ');
}

function atualizarOrcamento(salvarConfig = true) {
  const config = lerConfigOrcamentoDaTela();
  if (salvarConfig) salvarConfigOrcamento(config);

  const resultado = calcularOrcamentoValores({
    ...config,
    km: el('orc-km')?.value,
    tempoMin: el('orc-tempo')?.value,
    pedagios: el('orc-pedagios')?.value,
    adicional: el('orc-adicional')?.value,
  });

  el('orc-custo-carro-km').textContent = formatCurrency(resultado.custoCarroKm);
  el('orc-custo-comb-km').textContent = formatCurrency(resultado.custoCombustivelKm);
  el('orc-custo-total-km').textContent = formatCurrency(resultado.custoTotalKm);
  el('orc-valor-minuto-resumo').textContent = formatCurrency(config.valorMinuto);
  el('orc-preco-final').textContent = formatCurrency(resultado.precoFinal);
  el('orc-preco-km').textContent = formatCurrency(resultado.precoKm);

  const avisos = [];
  if (config.kmSemana <= 0) avisos.push('Informe os km por semana para calcular o custo do carro por km.');
  if (config.consumoKmLitro <= 0) avisos.push('Informe o consumo em km/l para calcular o combustível por km.');
  el('orc-config-msg').textContent = avisos.join(' ');
  el('orc-msg').textContent =
    resultado.km > 0 ? '' : 'Informe os KM da viagem para ver o preço e o R$/km.';

  el('orc-detalhamento').innerHTML = [
    ['KM x custo total por km', resultado.valorKm],
    ['Tempo de viagem', resultado.valorTempo],
    ['Pedágios', resultado.pedagios],
    ['Valor adicional', resultado.adicional],
    ['Preço final', resultado.precoFinal],
  ]
    .map(
      ([rotulo, valor]) =>
        `<div><span>${rotulo}</span><strong>${formatCurrency(valor)}</strong></div>`,
    )
    .join('');

  el('orc-texto-cliente').value = montarTextoClienteOrcamento(resultado);
  return resultado;
}

// ---- Seleção de endereço e busca automática de rota ----
// Primeiro tenta o Google (Places: empresa pelo nome; Routes: KM, tempo
// com trânsito e pedágio ida/volta) através da Edge Function
// `google-maps` do Supabase, que guarda a chave no servidor. A chave
// NUNCA fica aqui no front-end. Se a função não estiver configurada ou
// falhar, cai automaticamente para o gratuito: sugestões Photon/
// OpenStreetMap e rota OSRM, com pedágio manual, sem travar a tela.
// Seleção guarda placeId (Google) e/ou latitude/longitude; a rota usa
// isso sem geocodificar o texto de novo de forma ambígua.
let ultimaChaveBuscaRota = '';
let buscaRotaEmAndamento = false;

const ORCAMENTO_ENDERECOS = {
  'orc-inicio': { sugestoesId: 'orc-inicio-sugestoes', rotulo: 'início' },
  'orc-destino': { sugestoesId: 'orc-destino-sugestoes', rotulo: 'destino' },
};
const orcamentoEnderecoSelecionado = {
  'orc-inicio': null,
  'orc-destino': null,
};
const orcamentoSugestoesTimers = {};
const orcamentoSugestoesSequencia = { 'orc-inicio': 0, 'orc-destino': 0 };
// Session token do Places por campo: agrupa autocomplete + place details
// numa sessão de cobrança; renova depois de selecionar.
const orcamentoSessionTokens = { 'orc-inicio': null, 'orc-destino': null };
// Se o Google falhar/não estiver configurado, não fica tentando a cada
// tecla: espera o cooldown e usa o fallback gratuito nesse meio-tempo.
let googleMapsCooldownAte = 0;
// Valor de pedágio preenchido automaticamente; se o endereço mudar,
// ele sai da tela junto com KM/tempo (não fica pedágio de rota antiga).
let pedagioAutomaticoOrcamento = null;

function novoSessionTokenOrcamento(campoId) {
  const token = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  orcamentoSessionTokens[campoId] = token;
  return token;
}

function sessionTokenOrcamento(campoId) {
  return orcamentoSessionTokens[campoId] || novoSessionTokenOrcamento(campoId);
}

async function chamarGoogleMaps(corpo) {
  if (Date.now() < googleMapsCooldownAte) {
    throw new Error('google_indisponivel');
  }
  if (!supabaseClient?.functions?.invoke) {
    throw new Error('google_indisponivel');
  }
  let resultado;
  try {
    resultado = await Promise.race([
      supabaseClient.functions.invoke('google-maps', { body: corpo }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('google_timeout')), 12000),
      ),
    ]);
  } catch (error) {
    googleMapsCooldownAte = Date.now() + 60_000;
    throw error;
  }
  const { data, error } = resultado || {};
  if (error) {
    let codigo = '';
    try {
      const detalhe = await error.context?.clone?.().json();
      codigo = detalhe?.error?.code || '';
    } catch (e) { /* sem detalhe legível: trata como indisponível */ }
    // Não configurado/sem sessão: cooldown longo, fallback assume.
    googleMapsCooldownAte =
      Date.now() + (codigo === 'google_nao_configurado' ? 10 * 60_000 : 60_000);
    throw new Error(codigo || 'google_indisponivel');
  }
  if (data?.error) {
    googleMapsCooldownAte = Date.now() + 60_000;
    throw new Error(data.error.code || 'google_erro');
  }
  return data;
}

const UF_POR_ESTADO = {
  Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA',
  Ceará: 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', Goiás: 'GO',
  Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS',
  'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR',
  Pernambuco: 'PE', Piauí: 'PI', 'Rio de Janeiro': 'RJ',
  'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO',
  Roraima: 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', Sergipe: 'SE',
  Tocantins: 'TO',
};

function limparCamposRotaAutomatica() {
  if (el('orc-km')) el('orc-km').value = '';
  if (el('orc-tempo')) el('orc-tempo').value = '';
  const pedagios = el('orc-pedagios');
  if (
    pedagios &&
    pedagioAutomaticoOrcamento !== null &&
    pedagios.value === pedagioAutomaticoOrcamento
  ) {
    pedagios.value = '';
  }
  pedagioAutomaticoOrcamento = null;
}

function limparKmTempoOrcamento() {
  limparCamposRotaAutomatica();
  ultimaChaveBuscaRota = '';
  atualizarOrcamento();
}

function fecharSugestoesEndereco(campoId) {
  const config = ORCAMENTO_ENDERECOS[campoId];
  if (!config) return;
  orcamentoSugestoesSequencia[campoId] += 1;
  clearTimeout(orcamentoSugestoesTimers[campoId]);
  el(config.sugestoesId)?.classList.add('hidden');
  el(campoId)?.setAttribute('aria-expanded', 'false');
}

function fecharTodasSugestoesEndereco() {
  Object.keys(ORCAMENTO_ENDERECOS).forEach(fecharSugestoesEndereco);
}

function formatarSugestaoEndereco(propriedades = {}) {
  const rua = propriedades.street || propriedades.name || '';
  const numero = propriedades.housenumber || '';
  const titulo = [rua, numero].filter(Boolean).join(', ') || 'Endereço sem nome';
  const uf = UF_POR_ESTADO[propriedades.state] || propriedades.state || '';
  const cidadeUf = [propriedades.city, uf].filter(Boolean).join(' - ');
  const subtitulo = [propriedades.district, cidadeUf, propriedades.postcode]
    .filter(Boolean)
    .join(' • ');
  return { titulo, subtitulo };
}

function textoEnderecoSelecionado(sugestao, textoDigitado = '') {
  if (sugestao.fonte === 'google') {
    return [sugestao.titulo, sugestao.subtitulo].filter(Boolean).join(', ');
  }
  let titulo = sugestao.titulo;
  // Se o motorista digitou o número e a sugestão é só o trecho da rua,
  // preserva o número no texto final. As coordenadas continuam as da
  // sugestão selecionada.
  if (!sugestao.numero) {
    const numeroDigitado = String(textoDigitado).match(/(?:,|\s)(\d{1,6})(?:\s|,|$)/)?.[1];
    if (numeroDigitado && !titulo.includes(numeroDigitado)) {
      titulo = `${titulo}, ${numeroDigitado}`;
    }
  }
  const partes = [titulo, sugestao.distrito, sugestao.cidadeUf, sugestao.cep]
    .filter(Boolean);
  return [...new Set(partes)].join(', ');
}

async function buscarSugestoesPhoton(texto) {
  const params = new URLSearchParams({
    q: texto,
    limit: '10',
    // Viés para a região de Campinas, onde o motorista costuma rodar.
    lat: '-22.9',
    lon: '-47.06',
  });
  const dados = await fetchJsonComTimeout(
    `https://photon.komoot.io/api?${params.toString()}`,
    10000,
  );
  const vistos = new Set();
  return (Array.isArray(dados?.features) ? dados.features : [])
    .filter((feature) => feature?.properties?.countrycode === 'BR')
    .map((feature) => {
      const propriedades = feature.properties || {};
      const [lon, lat] = feature.geometry?.coordinates || [];
      const { titulo, subtitulo } = formatarSugestaoEndereco(propriedades);
      const uf = UF_POR_ESTADO[propriedades.state] || propriedades.state || '';
      return {
        titulo,
        subtitulo,
        numero: propriedades.housenumber || '',
        distrito: propriedades.district || '',
        cidadeUf: [propriedades.city, uf].filter(Boolean).join(' - '),
        cep: propriedades.postcode || '',
        lat: Number(lat),
        lon: Number(lon),
      };
    })
    .filter((sugestao) => {
      if (!Number.isFinite(sugestao.lat) || !Number.isFinite(sugestao.lon)) return false;
      const chave = `${sugestao.titulo}|${sugestao.subtitulo}|${sugestao.lat.toFixed(5)},${sugestao.lon.toFixed(5)}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .slice(0, 5);
}

async function buscarSugestoesEndereco(texto, campoId) {
  try {
    const dados = await chamarGoogleMaps({
      action: 'autocomplete',
      input: texto,
      sessionToken: sessionTokenOrcamento(campoId),
    });
    const sugestoes = (Array.isArray(dados?.sugestoes) ? dados.sugestoes : [])
      .filter((sugestao) => sugestao?.placeId && sugestao?.titulo)
      .slice(0, 5)
      .map((sugestao) => ({
        fonte: 'google',
        placeId: sugestao.placeId,
        titulo: sugestao.titulo,
        subtitulo: sugestao.subtitulo || '',
        numero: '',
        distrito: '',
        cidadeUf: '',
        cep: '',
        lat: null,
        lon: null,
      }));
    if (sugestoes.length) return sugestoes;
  } catch (error) {
    // Google não configurado/indisponível: fallback gratuito abaixo,
    // sem mensagem assustadora para o motorista.
  }
  return buscarSugestoesPhoton(texto);
}

function mostrarMensagemSugestoes(campoId, mensagem) {
  const config = ORCAMENTO_ENDERECOS[campoId];
  const lista = el(config.sugestoesId);
  if (!lista) return;
  lista.replaceChildren();
  const item = document.createElement('div');
  item.className = 'orc-sugestoes-msg';
  item.textContent = mensagem;
  lista.appendChild(item);
  lista.classList.remove('hidden');
  el(campoId)?.setAttribute('aria-expanded', 'true');
}

async function selecionarSugestaoEndereco(campoId, sugestao) {
  const campo = el(campoId);
  if (!campo) return;
  let selecionado = {
    texto: textoEnderecoSelecionado(sugestao, campo.value),
    fonte: sugestao.fonte || 'photon',
    placeId: sugestao.placeId || null,
    lat: Number.isFinite(sugestao.lat) ? sugestao.lat : null,
    lon: Number.isFinite(sugestao.lon) ? sugestao.lon : null,
  };
  fecharSugestoesEndereco(campoId);
  if (selecionado.fonte === 'google' && selecionado.placeId) {
    const msg = el('orc-rota-msg');
    if (msg) msg.textContent = 'Confirmando endereço selecionado...';
    try {
      const lugar = await chamarGoogleMaps({
        action: 'place',
        placeId: selecionado.placeId,
        sessionToken: sessionTokenOrcamento(campoId),
      });
      const nome = lugar?.nome || sugestao.titulo;
      const endereco = lugar?.endereco || sugestao.subtitulo;
      selecionado = {
        ...selecionado,
        texto: [nome, endereco].filter(Boolean).join(', '),
        lat: Number.isFinite(lugar?.lat) ? lugar.lat : null,
        lon: Number.isFinite(lugar?.lng) ? lugar.lng : null,
      };
    } catch (error) {
      // Sem detalhes, o placeId sozinho já resolve a rota no Google.
    }
    novoSessionTokenOrcamento(campoId);
  }
  const texto = selecionado.texto;
  orcamentoEnderecoSelecionado[campoId] = selecionado;
  campo.value = texto;
  limparKmTempoOrcamento();

  const inicioSelecionado = orcamentoEnderecoSelecionado['orc-inicio'];
  const destinoSelecionado = orcamentoEnderecoSelecionado['orc-destino'];
  if (inicioSelecionado && destinoSelecionado) {
    buscarKmTempoOrcamento({ forcar: true });
  } else {
    const msg = el('orc-rota-msg');
    if (msg) {
      msg.textContent = 'Endereço selecionado. Selecione também o outro endereço para buscar KM e tempo.';
    }
  }
}

function renderizarSugestoesEndereco(campoId, sugestoes) {
  const config = ORCAMENTO_ENDERECOS[campoId];
  const lista = el(config.sugestoesId);
  if (!lista) return;
  lista.replaceChildren();

  if (!sugestoes.length) {
    mostrarMensagemSugestoes(
      campoId,
      'Nenhum endereço encontrado. Inclua bairro e cidade, ou busque pela rua da empresa.',
    );
    return;
  }

  sugestoes.forEach((sugestao) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'orc-sugestao';
    botao.setAttribute('role', 'option');

    const titulo = document.createElement('strong');
    titulo.textContent = sugestao.titulo;
    botao.appendChild(titulo);

    if (sugestao.subtitulo) {
      const subtitulo = document.createElement('span');
      subtitulo.textContent = sugestao.subtitulo;
      botao.appendChild(subtitulo);
    }

    // pointerdown antes do blur do campo, para o toque não fechar a lista
    // antes de registrar a seleção no celular.
    botao.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      selecionarSugestaoEndereco(campoId, sugestao);
    });
    botao.addEventListener('click', (event) => {
      event.preventDefault();
      // Toque/mouse já selecionou no pointerdown. Teclado (Enter/Espaço)
      // gera click sem pointerdown, então seleciona aqui.
      if (event.detail === 0) selecionarSugestaoEndereco(campoId, sugestao);
    });
    lista.appendChild(botao);
  });

  lista.classList.remove('hidden');
  el(campoId)?.setAttribute('aria-expanded', 'true');
}

function agendarSugestoesEndereco(campoId) {
  clearTimeout(orcamentoSugestoesTimers[campoId]);
  const texto = el(campoId)?.value.trim() || '';
  const sequencia = ++orcamentoSugestoesSequencia[campoId];

  if (texto.length < 3) {
    fecharSugestoesEndereco(campoId);
    return;
  }

  orcamentoSugestoesTimers[campoId] = setTimeout(async () => {
    if (sequencia !== orcamentoSugestoesSequencia[campoId]) return;
    if (document.activeElement !== el(campoId)) return;
    mostrarMensagemSugestoes(campoId, 'Buscando endereços...');
    try {
      const sugestoes = await buscarSugestoesEndereco(texto, campoId);
      if (sequencia !== orcamentoSugestoesSequencia[campoId]) return;
      if (document.activeElement !== el(campoId)) return;
      if ((el(campoId)?.value.trim() || '') !== texto) return;
      renderizarSugestoesEndereco(campoId, sugestoes);
    } catch (error) {
      if (sequencia !== orcamentoSugestoesSequencia[campoId]) return;
      mostrarMensagemSugestoes(
        campoId,
        'Não consegui buscar sugestões agora. Confira a conexão ou complete o endereço com bairro e cidade.',
      );
    }
  }, 600);
}

function aoEditarEnderecoOrcamento(campoId) {
  const campo = el(campoId);
  const selecionado = orcamentoEnderecoSelecionado[campoId];
  if (selecionado && campo.value !== selecionado.texto) {
    orcamentoEnderecoSelecionado[campoId] = null;
  }
  // Endereço mudou: KM/tempo da rota anterior não valem mais.
  limparKmTempoOrcamento();
  agendarSugestoesEndereco(campoId);
}

function setupAutocompleteEnderecoOrcamento() {
  Object.keys(ORCAMENTO_ENDERECOS).forEach((campoId) => {
    const campo = el(campoId);
    if (!campo) return;
    campo.addEventListener('input', () => aoEditarEnderecoOrcamento(campoId));
    campo.addEventListener('focus', () => {
      if (!orcamentoEnderecoSelecionado[campoId]) {
        agendarSugestoesEndereco(campoId);
      }
    });
    campo.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') fecharSugestoesEndereco(campoId);
      if (event.key === 'ArrowDown') {
        const primeira = el(ORCAMENTO_ENDERECOS[campoId].sugestoesId)
          ?.querySelector('.orc-sugestao');
        if (primeira) {
          event.preventDefault();
          primeira.focus();
        }
      }
    });
    campo.addEventListener('change', () => {
      // Se o motorista só passou para o outro campo de endereço, ainda
      // vai selecionar/digitar; não busca rota no meio da edição.
      setTimeout(() => {
        const ativo = document.activeElement?.id;
        if (ativo === 'orc-inicio' || ativo === 'orc-destino') return;
        buscarKmTempoOrcamento();
      }, 0);
    });
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('.orc-endereco-wrap')) {
      fecharTodasSugestoesEndereco();
    }
  });
}

function chaveBuscaRota(inicio, destino) {
  const normalizar = (valor) =>
    String(valor || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  const parte = (campoId, texto) => {
    const selecionado = orcamentoEnderecoSelecionado[campoId];
    if (selecionado?.placeId) return `place:${selecionado.placeId}`;
    if (Number.isFinite(selecionado?.lat) && Number.isFinite(selecionado?.lon)) {
      return `${selecionado.lat.toFixed(6)},${selecionado.lon.toFixed(6)}`;
    }
    return normalizar(texto);
  };
  return `${parte('orc-inicio', inicio)}|${parte('orc-destino', destino)}`;
}

async function fetchJsonComTimeout(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resposta = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'Accept-Language': 'pt-BR' },
    });
    if (!resposta.ok) {
      throw new Error(`Serviço de rota respondeu ${resposta.status}.`);
    }
    return await resposta.json();
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('A busca da rota demorou demais. Tente novamente.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function geocodificarEnderecoOrcamento(endereco, rotulo) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    countrycodes: 'br',
    q: endereco,
  });
  const dados = await fetchJsonComTimeout(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
  );
  const primeiro = Array.isArray(dados) ? dados[0] : null;
  const lat = Number(primeiro?.lat);
  const lon = Number(primeiro?.lon);
  if (!primeiro || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(
      `Não encontrei o endereço de ${rotulo}. Selecione uma sugestão ou deixe o endereço mais completo, com bairro, cidade e estado.`,
    );
  }
  return { lat, lon };
}

async function buscarRotaOsrm(inicio, destino) {
  const inicioSelecionado = orcamentoEnderecoSelecionado['orc-inicio'];
  const destinoSelecionado = orcamentoEnderecoSelecionado['orc-destino'];

  let origem = inicioSelecionado
    ? { lat: inicioSelecionado.lat, lon: inicioSelecionado.lon }
    : null;
  let geocodificou = false;
  if (!origem) {
    origem = await geocodificarEnderecoOrcamento(inicio, 'início');
    geocodificou = true;
  }

  let chegada = destinoSelecionado
    ? { lat: destinoSelecionado.lat, lon: destinoSelecionado.lon }
    : null;
  if (!chegada) {
    // Nominatim público pede no máximo 1 requisição por segundo.
    if (geocodificou) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    chegada = await geocodificarEnderecoOrcamento(destino, 'destino');
  }

  const coordenadas =
    `${origem.lon},${origem.lat};${chegada.lon},${chegada.lat}`;
  const dados = await fetchJsonComTimeout(
    `https://router.project-osrm.org/route/v1/driving/${coordenadas}?overview=false&steps=false`,
  );
  const rota = dados?.routes?.[0];
  const distanciaMetros = Number(rota?.distance);
  const duracaoSegundos = Number(rota?.duration);
  if (
    dados?.code !== 'Ok' ||
    !Number.isFinite(distanciaMetros) ||
    !Number.isFinite(duracaoSegundos)
  ) {
    throw new Error('Não encontrei uma rota de carro entre esses endereços.');
  }
  return {
    km: Math.round(distanciaMetros / 100) / 10,
    tempoMin: Math.ceil(duracaoSegundos / 60),
    fonte: 'osrm',
  };
}

function pontoGoogleOrcamento(campoId, texto) {
  const selecionado = orcamentoEnderecoSelecionado[campoId];
  if (selecionado?.placeId) return { placeId: selecionado.placeId };
  if (Number.isFinite(selecionado?.lat) && Number.isFinite(selecionado?.lon)) {
    return { lat: selecionado.lat, lng: selecionado.lon };
  }
  return { address: texto };
}

async function buscarRotaViagem(inicio, destino) {
  try {
    const dados = await chamarGoogleMaps({
      action: 'route',
      origin: pontoGoogleOrcamento('orc-inicio', inicio),
      destination: pontoGoogleOrcamento('orc-destino', destino),
    });
    const km = Number(dados?.km);
    const tempoMin = Number(dados?.tempoMin);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(tempoMin)) {
      throw new Error('google_resposta_invalida');
    }
    return {
      km,
      tempoMin,
      fonte: 'google',
      pedagioIda: dados.pedagioIda ?? null,
      pedagioVolta: dados.pedagioVolta ?? null,
      pedagioTotal: dados.pedagioTotal ?? null,
      moeda: dados.moeda || null,
      pedagioDisponivel: Boolean(dados.pedagioDisponivel),
    };
  } catch (error) {
    // Fallback gratuito: KM/tempo pelo OSRM e pedágio manual.
    return buscarRotaOsrm(inicio, destino);
  }
}

async function buscarKmTempoOrcamento({ forcar = false } = {}) {
  const inicio = el('orc-inicio')?.value.trim() || '';
  const destino = el('orc-destino')?.value.trim() || '';
  const msg = el('orc-rota-msg');
  const botao = el('btn-orc-buscar-rota');

  if (!inicio || !destino) {
    limparKmTempoOrcamento();
    if (forcar && msg) {
      msg.textContent = 'Preencha e selecione o endereço de início e o de destino para buscar KM e tempo.';
    }
    return;
  }

  const chave = chaveBuscaRota(inicio, destino);
  if (buscaRotaEmAndamento) return;
  if (!forcar && chave === ultimaChaveBuscaRota) return;

  buscaRotaEmAndamento = true;
  ultimaChaveBuscaRota = chave;
  // Nova busca: KM/tempo/pedágio automático antigos saem da tela até
  // a rota nova chegar.
  limparCamposRotaAutomatica();
  atualizarOrcamento();
  if (botao) {
    botao.disabled = true;
    botao.textContent = 'Buscando rota...';
  }
  if (msg) msg.textContent = 'Buscando KM e tempo da rota...';

  try {
    const rota = await buscarRotaViagem(inicio, destino);
    // Se os endereços mudaram durante a busca, não sobrescreve a tela
    // com resultado do par antigo.
    const chaveAtual = chaveBuscaRota(
      el('orc-inicio')?.value.trim() || '',
      el('orc-destino')?.value.trim() || '',
    );
    if (chaveAtual !== chave) {
      if (ultimaChaveBuscaRota === chave) ultimaChaveBuscaRota = '';
      limparKmTempoOrcamento();
      queueMicrotask(() => buscarKmTempoOrcamento());
      return;
    }

    el('orc-km').value = rota.km.toFixed(1);
    el('orc-tempo').value = rota.tempoMin;
    let detalhePedagio = 'pedágios continuam manuais.';
    if (
      rota.fonte === 'google' &&
      rota.pedagioDisponivel &&
      Number.isFinite(rota.pedagioTotal) &&
      (!rota.moeda || rota.moeda === 'BRL')
    ) {
      // Pedágio ida+volta já somado no campo: valor adicional é só
      // para outra coisa, senão o pedágio de volta entra duas vezes.
      el('orc-pedagios').value = rota.pedagioTotal.toFixed(2);
      pedagioAutomaticoOrcamento = el('orc-pedagios').value;
      detalhePedagio =
        `pedágio estimado ida ${formatCurrency(rota.pedagioIda)} + volta ` +
        `${formatCurrency(rota.pedagioVolta)} = ${formatCurrency(rota.pedagioTotal)}, ` +
        'já somado no campo Pedágios e editável. Não coloque o pedágio ' +
        'de volta no valor adicional.';
    } else if (rota.fonte === 'google') {
      detalhePedagio =
        'o Google não retornou pedágio para essa rota; confira e preencha manualmente.';
    }
    atualizarOrcamento();
    if (msg) {
      msg.textContent =
        `Rota encontrada: ${formatarNumero(rota.km)} km, cerca de ` +
        `${rota.tempoMin} min. Confira os endereços; ${detalhePedagio}`;
    }
  } catch (error) {
    // Permite tentar de novo o mesmo par depois de um erro e nunca
    // mantém KM/tempo de uma rota anterior.
    if (ultimaChaveBuscaRota === chave) ultimaChaveBuscaRota = '';
    limparKmTempoOrcamento();
    if (msg) {
      const mensagemConhecida = /^(Não |Serviço |A busca )/.test(error?.message || '');
      msg.textContent = mensagemConhecida
        ? error.message
        : 'Não consegui buscar a rota agora. Confira a conexão ou preencha KM e tempo manualmente.';
    }
  } finally {
    buscaRotaEmAndamento = false;
    if (botao) {
      botao.disabled = false;
      botao.textContent = 'Buscar KM e tempo';
    }
  }
}

async function copiarTextoOrcamento() {
  const texto = el('orc-texto-cliente').value;
  const msg = el('orc-copiar-msg');
  try {
    await navigator.clipboard.writeText(texto);
    msg.textContent = 'Texto copiado.';
  } catch (error) {
    el('orc-texto-cliente').select();
    document.execCommand('copy');
    msg.textContent = 'Texto copiado.';
  }
}

async function compartilharTextoOrcamento() {
  const texto = el('orc-texto-cliente').value;
  if (navigator.share) {
    try {
      await navigator.share({ text: texto });
      el('orc-copiar-msg').textContent = '';
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  await copiarTextoOrcamento();
}

if (typeof window !== 'undefined') {
  window.ControleOrcamento = {
    calcular: calcularOrcamentoValores,
    buscarRota: buscarRotaViagem,
    buscarSugestoes: buscarSugestoesEndereco,
    selecionarEndereco: selecionarSugestaoEndereco,
    enderecosSelecionados: orcamentoEnderecoSelecionado,
  };
}

function setActiveView(viewName) {
  state.activeView = viewName;
  const views = {
    lancamentos: ['view-lancamentos', 'tab-lancamentos'],
    relatorios: ['view-relatorios', 'tab-relatorios'],
    orcamento: ['view-orcamento', 'tab-orcamento'],
  };

  Object.entries(views).forEach(([nome, [viewId, tabId]]) => {
    el(viewId)?.classList.toggle('hidden', nome !== viewName);
    el(tabId)?.classList.toggle('active', nome === viewName);
  });
}

function setActiveReport(periodo) {
  state.activeReport = periodo;
  document.querySelectorAll('.report-periods button').forEach((button) => {
    button.classList.toggle('active', button.dataset.period === periodo);
  });
  renderDashboard();
}

function handleReportFilterChange() {
  state.reportMonth = el('report-month-filter').value;
  state.reportYear = el('report-year-filter').value;
  renderDashboard();
}

function setupEventListeners() {
  const campos = ['bruto', 'km', 'comb', 'alim', 'outros', 'bonus'];

  campos.forEach((campo) => {
    el(campo).addEventListener('input', calc);
  });

  el('data').addEventListener('change', tratarSelecaoData);

  el('tab-login').addEventListener('click', () => {
    state.modoAuth = 'login';
    updateAuthMode();
  });

  el('tab-signup').addEventListener('click', () => {
    state.modoAuth = 'signup';
    updateAuthMode();
  });

  el('tab-lancamentos').addEventListener('click', () => setActiveView('lancamentos'));
  el('tab-relatorios').addEventListener('click', () => setActiveView('relatorios'));
  el('tab-orcamento').addEventListener('click', () => setActiveView('orcamento'));

  [
    ...Object.values(ORCAMENTO_CAMPOS_CONFIG),
    'orc-inicio',
    'orc-destino',
    'orc-km',
    'orc-tempo',
    'orc-pedagios',
    'orc-adicional',
  ].forEach((campo) => {
    el(campo)?.addEventListener('input', () => atualizarOrcamento());
    el(campo)?.addEventListener('change', () => atualizarOrcamento());
  });
  el('btn-orc-buscar-rota')?.addEventListener('click', () =>
    buscarKmTempoOrcamento({ forcar: true }),
  );
  // Pedágio editado na mão deixa de ser automático: mudar o endereço
  // depois não apaga o valor que o motorista conferiu.
  el('orc-pedagios')?.addEventListener('input', (event) => {
    if (event.target.value !== pedagioAutomaticoOrcamento) {
      pedagioAutomaticoOrcamento = null;
    }
  });
  setupAutocompleteEnderecoOrcamento();
  el('btn-orc-copiar')?.addEventListener('click', copiarTextoOrcamento);
  el('btn-orc-compartilhar')?.addEventListener('click', compartilharTextoOrcamento);
  document.querySelectorAll('.report-periods button').forEach((button) => {
    button.addEventListener('click', () => setActiveReport(button.dataset.period));
  });

  el('report-month-filter').addEventListener('change', handleReportFilterChange);
  el('report-year-filter').addEventListener('change', handleReportFilterChange);

  el('btn-auth-submit').addEventListener('click', executarAuth);
  el('btn-salvar').addEventListener('click', salvar);
  el('btn-cancelar-edicao').addEventListener('click', cancelarEdicao);
  el('tbody').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const registro = state.cacheDias.find((dia) => (
      button.dataset.recordId !== undefined
        ? String(dia.id) === button.dataset.recordId
        : dia.data === button.dataset.date
    ));
    if (!registro) return;

    if (button.dataset.action === 'edit') {
      el('data').value = registro.data;
      prepararModoEdicao(registro.data, registro);
      el('bruto').focus();
    } else if (button.dataset.action === 'delete') {
      excluirDia(registro);
    }
  });
  el('btn-exportar').addEventListener('click', exportar);
  el('btn-logout').addEventListener('click', fazerLogout);
}

function setupPwaInstall() {
  const installButtons = document.querySelectorAll('.install-btn');
  installButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      if (!installPromptEvent) return;

      await installPromptEvent.prompt();
      await installPromptEvent.userChoice;
      installPromptEvent = null;
      installButtons.forEach((installButton) => {
        installButton.classList.add('hidden');
      });
    });
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPromptEvent = event;
    installButtons.forEach((button) => {
      button.classList.remove('hidden');
    });
  });

  window.addEventListener('appinstalled', () => {
    installPromptEvent = null;
    installButtons.forEach((button) => {
      button.classList.add('hidden');
    });
  });
}

function init() {
  setupDate();
  setupEventListeners();
  setupPwaInstall();
  updateAuthMode();
  preencherConfigOrcamento(ORCAMENTO_CONFIG_PADRAO);
  atualizarOrcamento(false);
  setActiveView('lancamentos');
  calc();
  checarSessao();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service Worker não foi registrado:', error);
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
