// Normalização pura das respostas do Google (sem rede e sem chave),
// separada para poder ser testada fora do runtime do Supabase.

export interface SugestaoNormalizada {
  placeId: string;
  titulo: string;
  subtitulo: string;
}

export interface LugarNormalizado {
  placeId: string;
  nome: string;
  endereco: string;
  lat: number | null;
  lng: number | null;
}

export interface TrechoRota {
  km: number;
  tempoMin: number;
  pedagio: number | null;
  moeda: string | null;
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

export function normalizarAutocomplete(dados: unknown): SugestaoNormalizada[] {
  const sugestoes = (dados as { suggestions?: unknown[] })?.suggestions;
  if (!Array.isArray(sugestoes)) return [];
  const resultado: SugestaoNormalizada[] = [];
  for (const item of sugestoes) {
    const predicao = (item as { placePrediction?: Record<string, unknown> })
      ?.placePrediction;
    if (!predicao) continue;
    const placeId = texto(predicao.placeId);
    if (!placeId) continue;
    const estruturado = predicao.structuredFormat as
      | { mainText?: { text?: unknown }; secondaryText?: { text?: unknown } }
      | undefined;
    const titulo = texto(estruturado?.mainText?.text) ||
      texto((predicao.text as { text?: unknown })?.text);
    if (!titulo) continue;
    resultado.push({
      placeId,
      titulo,
      subtitulo: texto(estruturado?.secondaryText?.text),
    });
    if (resultado.length >= 5) break;
  }
  return resultado;
}

export function normalizarLugar(dados: unknown): LugarNormalizado {
  const lugar = (dados ?? {}) as Record<string, unknown>;
  const local = (lugar.location ?? {}) as Record<string, unknown>;
  const lat = Number(local.latitude);
  const lng = Number(local.longitude);
  return {
    placeId: texto(lugar.id),
    nome: texto((lugar.displayName as { text?: unknown })?.text),
    endereco: texto(lugar.formattedAddress),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
}

// Money do Google: { currencyCode, units (string), nanos }.
// Ex.: R$ 14,30 -> units "14", nanos 300000000.
export function dinheiroParaNumero(dinheiro: unknown): number | null {
  if (!dinheiro || typeof dinheiro !== "object") return null;
  const { units, nanos } = dinheiro as { units?: unknown; nanos?: unknown };
  const unidades = Number(units ?? 0);
  const nano = Number(nanos ?? 0);
  if (!Number.isFinite(unidades) || !Number.isFinite(nano)) return null;
  const sinal = unidades < 0 || nano < 0 ? -1 : 1;
  const valor = Math.abs(unidades) + Math.abs(nano) / 1e9;
  return Math.round(sinal * valor * 100) / 100;
}

export function normalizarTrechoRota(dados: unknown): TrechoRota | null {
  const rotas = (dados as { routes?: unknown[] })?.routes;
  const rota = Array.isArray(rotas) ? rotas[0] : null;
  if (!rota || typeof rota !== "object") return null;
  const { distanceMeters, duration, travelAdvisory } = rota as {
    distanceMeters?: unknown;
    duration?: unknown;
    travelAdvisory?: { tollInfo?: { estimatedPrice?: unknown[] } };
  };
  const metros = Number(distanceMeters);
  const segundos = Number(String(duration ?? "").replace(/s$/, ""));
  if (!Number.isFinite(metros) || metros < 0 || !Number.isFinite(segundos)) {
    return null;
  }

  // Sem tollInfo: pedágio desconhecido (null), nunca zero inventado.
  // Com tollInfo e estimatedPrice vazio: rota sem pedágio conhecido (0).
  let pedagio: number | null = null;
  let moeda: string | null = null;
  const tollInfo = travelAdvisory?.tollInfo;
  if (tollInfo && typeof tollInfo === "object") {
    const precos = Array.isArray(tollInfo.estimatedPrice)
      ? tollInfo.estimatedPrice
      : [];
    if (!precos.length) {
      pedagio = 0;
      moeda = "BRL";
    } else {
      // Prefere BRL se houver mais de uma moeda na lista.
      const emReais = precos.filter(
        (preco) =>
          texto((preco as { currencyCode?: unknown })?.currencyCode) === "BRL",
      );
      const escolhidos = emReais.length ? emReais : precos;
      let soma = 0;
      let valido = true;
      for (const preco of escolhidos) {
        const valor = dinheiroParaNumero(preco);
        if (valor === null) {
          valido = false;
          break;
        }
        soma += valor;
        moeda = texto((preco as { currencyCode?: unknown })?.currencyCode) ||
          moeda;
      }
      pedagio = valido ? Math.round(soma * 100) / 100 : null;
      if (!valido) moeda = null;
    }
  }

  return {
    km: Math.round(metros / 100) / 10,
    tempoMin: Math.ceil(segundos / 60),
    pedagio,
    moeda,
  };
}

export function combinarRotaIdaVolta(ida: TrechoRota, volta: TrechoRota) {
  const pedagioDisponivel = ida.pedagio !== null && volta.pedagio !== null;
  return {
    km: ida.km,
    tempoMin: ida.tempoMin,
    pedagioIda: ida.pedagio,
    pedagioVolta: volta.pedagio,
    pedagioTotal: pedagioDisponivel
      ? Math.round(((ida.pedagio as number) + (volta.pedagio as number)) * 100) / 100
      : null,
    moeda: ida.moeda || volta.moeda,
    pedagioDisponivel,
  };
}
