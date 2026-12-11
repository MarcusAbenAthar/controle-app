// Testes sem chave real: node --test tests/google-maps-normalize.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  combinarRotaIdaVolta,
  dinheiroParaNumero,
  normalizarAutocomplete,
  normalizarLugar,
  normalizarTrechoRota,
} from '../supabase/functions/google-maps/normalize.ts';

test('autocomplete: empresa pelo nome vira título/subtítulo', () => {
  const sugestoes = normalizarAutocomplete({
    suggestions: [
      {
        placePrediction: {
          placeId: 'ChIJexemplo',
          text: { text: 'Henkel LTDA, Av. José Alves de Oliveira, Jundiaí' },
          structuredFormat: {
            mainText: { text: 'Henkel LTDA' },
            secondaryText: { text: 'Av. José Alves de Oliveira, 5200 - Jundiaí, SP' },
          },
        },
      },
      { queryPrediction: { text: { text: 'henkel' } } },
    ],
  });
  assert.deepEqual(sugestoes, [
    {
      placeId: 'ChIJexemplo',
      titulo: 'Henkel LTDA',
      subtitulo: 'Av. José Alves de Oliveira, 5200 - Jundiaí, SP',
    },
  ]);
});

test('place: nome, endereço e coordenadas', () => {
  assert.deepEqual(
    normalizarLugar({
      id: 'ChIJexemplo',
      displayName: { text: 'Henkel LTDA' },
      formattedAddress: 'Av. José Alves de Oliveira, 5200 - Jundiaí, SP',
      location: { latitude: -23.1635, longitude: -47.012 },
    }),
    {
      placeId: 'ChIJexemplo',
      nome: 'Henkel LTDA',
      endereco: 'Av. José Alves de Oliveira, 5200 - Jundiaí, SP',
      lat: -23.1635,
      lng: -47.012,
    },
  );
});

test('pedágio: units + nanos viram reais com centavos', () => {
  assert.equal(
    dinheiroParaNumero({ currencyCode: 'BRL', units: '14', nanos: 300000000 }),
    14.3,
  );
  assert.equal(dinheiroParaNumero({ currencyCode: 'BRL', units: '0', nanos: 0 }), 0);
  assert.equal(dinheiroParaNumero(null), null);
});

test('rota: km, tempo e pedágio estimado', () => {
  const trecho = normalizarTrechoRota({
    routes: [
      {
        distanceMeters: 48123,
        duration: '3010s',
        travelAdvisory: {
          tollInfo: {
            estimatedPrice: [{ currencyCode: 'BRL', units: '14', nanos: 300000000 }],
          },
        },
      },
    ],
  });
  assert.deepEqual(trecho, { km: 48.1, tempoMin: 51, pedagio: 14.3, moeda: 'BRL' });
});

test('rota sem tollInfo: pedágio null, nunca zero inventado', () => {
  const trecho = normalizarTrechoRota({
    routes: [{ distanceMeters: 10000, duration: '600s' }],
  });
  assert.equal(trecho.pedagio, null);
  const combinado = combinarRotaIdaVolta(trecho, {
    km: 10, tempoMin: 10, pedagio: 5, moeda: 'BRL',
  });
  assert.equal(combinado.pedagioTotal, null);
  assert.equal(combinado.pedagioDisponivel, false);
});

test('ida e volta: pedágios separados e somados', () => {
  const combinado = combinarRotaIdaVolta(
    { km: 48.1, tempoMin: 51, pedagio: 14.3, moeda: 'BRL' },
    { km: 48.4, tempoMin: 53, pedagio: 14.3, moeda: 'BRL' },
  );
  assert.equal(combinado.pedagioIda, 14.3);
  assert.equal(combinado.pedagioVolta, 14.3);
  assert.equal(combinado.pedagioTotal, 28.6);
  assert.equal(combinado.pedagioDisponivel, true);
});
