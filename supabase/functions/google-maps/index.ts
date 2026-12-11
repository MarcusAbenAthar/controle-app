// Edge Function google-maps: ponte segura entre o PWA e o Google
// (Places API New + Routes API). A chave fica SOMENTE no segredo
// GOOGLE_MAPS_API_KEY do Supabase; nunca vai para o front-end.
//
// Ações (POST JSON, usuário logado obrigatório):
//   { action: "autocomplete", input, sessionToken }
//   { action: "place", placeId, sessionToken }
//   { action: "route", origin, destination }
// origin/destination: { placeId } | { lat, lng } | { address }
//
// Sem a chave configurada responde 503 { error: { code:
// "google_nao_configurado" } } e o app usa o fallback gratuito
// (Photon/OSRM) sem travar.

import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  combinarRotaIdaVolta,
  normalizarAutocomplete,
  normalizarLugar,
  normalizarTrechoRota,
} from "./normalize.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function responder(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function erro(code: string, message: string, status: number): Response {
  return responder({ error: { code, message } }, status);
}

// Limite simples por usuário, em memória da instância. É só uma trava
// best-effort contra abuso/loop; NÃO substitui quota e alerta de
// orçamento no Google Cloud (instâncias são efêmeras e paralelas).
const LIMITE_POR_MINUTO = 90;
const requisicoesPorUsuario = new Map<string, number[]>();

function dentroDoLimite(usuarioId: string): boolean {
  const agora = Date.now();
  const recentes = (requisicoesPorUsuario.get(usuarioId) || []).filter(
    (instante) => agora - instante < 60_000,
  );
  if (recentes.length >= LIMITE_POR_MINUTO) {
    requisicoesPorUsuario.set(usuarioId, recentes);
    return false;
  }
  recentes.push(agora);
  requisicoesPorUsuario.set(usuarioId, recentes);
  return true;
}

async function chamarGoogle(
  url: string,
  chave: string,
  init: RequestInit = {},
): Promise<unknown> {
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(12_000),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": chave,
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new Error("google_indisponivel");
  }
  if (!resposta.ok) {
    // Não repassa corpo do Google (pode conter detalhes da conta) nem chave.
    console.error(`Google respondeu ${resposta.status} para ${new URL(url).pathname}`);
    throw new Error("google_erro");
  }
  return await resposta.json();
}

function textoValido(valor: unknown, maximo: number): string {
  return typeof valor === "string" ? valor.trim().slice(0, maximo) : "";
}

function sessionTokenValido(valor: unknown): string | undefined {
  const token = textoValido(valor, 100);
  return /^[A-Za-z0-9_-]+$/.test(token) ? token : undefined;
}

type Ponto = { placeId?: unknown; lat?: unknown; lng?: unknown; address?: unknown };

// Converte { placeId } | { lat, lng } | { address } no Waypoint da Routes API.
function paraWaypoint(ponto: Ponto): Record<string, unknown> | null {
  if (!ponto || typeof ponto !== "object") return null;
  const placeId = textoValido(ponto.placeId, 300);
  if (placeId) {
    return /^[A-Za-z0-9_-]+$/.test(placeId) ? { placeId } : null;
  }
  const lat = Number(ponto.lat);
  const lng = Number(ponto.lng);
  if (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  ) {
    return { location: { latLng: { latitude: lat, longitude: lng } } };
  }
  const address = textoValido(ponto.address, 300);
  if (address.length >= 3) return { address };
  return null;
}

async function acaoAutocomplete(chave: string, corpo: Record<string, unknown>) {
  const input = textoValido(corpo.input, 200);
  if (input.length < 3) {
    return erro("entrada_invalida", "Digite pelo menos 3 caracteres.", 400);
  }
  const dados = await chamarGoogle(
    "https://places.googleapis.com/v1/places:autocomplete",
    chave,
    {
      method: "POST",
      body: JSON.stringify({
        input,
        languageCode: "pt-BR",
        regionCode: "BR",
        includedRegionCodes: ["br"],
        // Viés para a região de Campinas, sem restringir o resto do país.
        locationBias: {
          circle: {
            center: { latitude: -22.9056, longitude: -47.0596 },
            radius: 60000,
          },
        },
        sessionToken: sessionTokenValido(corpo.sessionToken),
      }),
    },
  );
  return responder({ sugestoes: normalizarAutocomplete(dados) });
}

async function acaoPlace(chave: string, corpo: Record<string, unknown>) {
  const placeId = textoValido(corpo.placeId, 300);
  if (!/^[A-Za-z0-9_-]+$/.test(placeId)) {
    return erro("entrada_invalida", "placeId inválido.", 400);
  }
  const params = new URLSearchParams({
    languageCode: "pt-BR",
    regionCode: "BR",
  });
  const sessionToken = sessionTokenValido(corpo.sessionToken);
  if (sessionToken) params.set("sessionToken", sessionToken);
  const dados = await chamarGoogle(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${params}`,
    chave,
    {
      headers: {
        "X-Goog-FieldMask": "id,displayName,formattedAddress,location",
      },
    },
  );
  return responder(normalizarLugar(dados));
}

async function trechoRota(
  chave: string,
  origem: Record<string, unknown>,
  destino: Record<string, unknown>,
) {
  const dados = await chamarGoogle(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    chave,
    {
      method: "POST",
      headers: {
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.travelAdvisory.tollInfo",
      },
      body: JSON.stringify({
        origin: origem,
        destination: destino,
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        extraComputations: ["TOLLS"],
        languageCode: "pt-BR",
        regionCode: "BR",
        units: "METRIC",
        // Sem campo de moeda na requisição da Routes API: o
        // estimatedPrice volta na moeda local (BRL no Brasil) e é
        // tratado em normalize.ts (units + nanos).
      }),
    },
  );
  return normalizarTrechoRota(dados);
}

async function acaoRoute(chave: string, corpo: Record<string, unknown>) {
  const origem = paraWaypoint(corpo.origin as Ponto);
  const destino = paraWaypoint(corpo.destination as Ponto);
  if (!origem || !destino) {
    return erro(
      "entrada_invalida",
      "Informe origem e destino válidos (placeId, coordenadas ou endereço).",
      400,
    );
  }
  // Ida e volta: o pedágio de volta entra separado e somado no total,
  // para o motorista não precisar colocá-lo no valor adicional.
  const [ida, volta] = await Promise.all([
    trechoRota(chave, origem, destino),
    trechoRota(chave, destino, origem),
  ]);
  if (!ida || !volta) {
    return erro(
      "rota_nao_encontrada",
      "Não encontrei uma rota de carro entre esses endereços.",
      404,
    );
  }
  return responder(combinarRotaIdaVolta(ida, volta));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (req.method !== "POST") {
    return erro("metodo_invalido", "Use POST.", 405);
  }

  // Usuário autenticado obrigatório: sem sessão, ninguém consome a chave.
  const autorizacao = req.headers.get("Authorization") || "";
  const token = autorizacao.replace(/^Bearer\s+/i, "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return erro("nao_autenticado", "Faça login para buscar endereços e rota.", 401);
  }
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return erro("nao_autenticado", "Sessão inválida ou expirada. Faça login de novo.", 401);
  }

  const chave = Deno.env.get("GOOGLE_MAPS_API_KEY");
  if (!chave) {
    return erro(
      "google_nao_configurado",
      "Google ainda não configurado no servidor.",
      503,
    );
  }

  if (!dentroDoLimite(user.id)) {
    return erro(
      "limite_excedido",
      "Muitas buscas em pouco tempo. Aguarde um minuto e tente de novo.",
      429,
    );
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return erro("entrada_invalida", "Corpo JSON inválido.", 400);
  }

  try {
    switch (corpo.action) {
      case "autocomplete":
        return await acaoAutocomplete(chave, corpo);
      case "place":
        return await acaoPlace(chave, corpo);
      case "route":
        return await acaoRoute(chave, corpo);
      default:
        return erro("entrada_invalida", "Ação desconhecida.", 400);
    }
  } catch (e) {
    const codigo = e instanceof Error ? e.message : "google_erro";
    return erro(
      codigo,
      "Não consegui consultar o Google agora. Tente novamente.",
      502,
    );
  }
});
