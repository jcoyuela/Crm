// Novela de ejemplo, escrita para Manglar.
import { newProject, newChapter, newScene, newEntry } from './core.js';
export function demoProject() {
  const s1 = newScene({ title: 'El pozo se calla', status: 'revision', summary: 'La bomba del pueblo se detiene de madrugada. Nohemí baja al pozo y encuentra un cable cortado.', text: 'La bomba dejó de sonar a las cuatro y diez, y fue el silencio lo que despertó a Nohemí.\n\nEn San Jacinto nadie oía ya aquel zumbido. Se dormía con él, se rezaba con él. Pero ella había crecido junto a la caseta, y el silencio le entró por los pies antes que por los oídos.\n\nBajó con la linterna entre los dientes. El tablero seguía encendido. El agua, veinte metros más abajo, seguía en su sitio.\n\nEl cable no se había quemado. Alguien lo había cortado, limpio, con paciencia.' });
  const s2 = newScene({ title: 'La fila de los baldes', status: 'borrador', summary: 'El pueblo hace fila en la quebrada. Don Evelio ofrece vender agua. Nohemí calla lo del cable.', text: '—¿Y para cuándo, Nohemí? —preguntó Don Evelio, sin bajarse del camión.\n\nDetrás de él, la fila de baldes llegaba hasta la ceiba.\n\n—Para cuando se pueda.\n\n—Yo puedo hoy. A veinte el barril.' });
  const s3 = newScene({ title: 'El cuaderno de Tomás', summary: 'Nohemí revisa la libreta de su padre y descubre que el pozo ya había sido saboteado antes.' });
  const s4 = newScene({ title: 'Lo que baja del cerro', summary: 'Siguiendo la tubería vieja, encuentra una toma clandestina en la finca de Evelio.' });
  s2.beats = [{ id: 'pulso-1', text: 'Nohemí nota que Evelio ya traía los barriles llenos antes de que alguien supiera de la avería. No lo dice en voz alta.', words: 200, done: false }];
  const no = newEntry({ type: 'personaje', name: 'Nohemí', aliases: ['Nohemí Paz'], description: 'Mecánica de bombas, 34 años. Aprendió el oficio de su padre. Habla poco y observa mucho. Le cuesta pedir ayuda.', notes: 'Decidir si se queda en el pueblo al final.', advances: [{ id: 'avance-1', sceneId: s3.id, text: 'Sabe que su padre ocultó el primer sabotaje.' }] });
  const ev = newEntry({ type: 'personaje', name: 'Don Evelio', aliases: ['Evelio'], description: 'Dueño del camión cisterna. Amable en público, siempre un paso adelante.', related: [no.id] });
  s1.povId = s2.povId = s3.povId = s4.povId = no.id;
  return newProject({
    title: 'El pozo de San Jacinto', genre: 'Misterio rural', premise: 'Cuando alguien sabotea el único pozo de su pueblo, una mecánica debe averiguar quién gana con la sed.', style: 'Frases cortas. Imágenes concretas. Diálogo seco, con raya.',
    chapters: [newChapter({ title: 'Capítulo 1. Silencio', act: 'Primer acto', scenes: [s1, s2] }), newChapter({ title: 'Capítulo 2. Papeles viejos', act: 'Segundo acto', scenes: [s3, s4] })],
    entries: [no, ev,
      newEntry({ type: 'personaje', name: 'Tomás', description: 'Padre de Nohemí, ya fallecido. Construyó la caseta y anotaba todo en un cuaderno.', related: [no.id] }),
      newEntry({ type: 'lugar', name: 'San Jacinto', description: 'Pueblo de cuatrocientas personas en una ladera seca. Una ceiba, una escuela, un solo pozo.' }),
      newEntry({ type: 'objeto', name: 'La bomba', aliases: ['bomba'], description: 'Bomba sumergible instalada hace veintidós años. Su zumbido marca el ritmo del pueblo.' })],
  });
}
