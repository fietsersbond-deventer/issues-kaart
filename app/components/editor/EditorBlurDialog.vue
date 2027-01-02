<template>
  <v-dialog
    :model-value="!!src"
    max-width="1100"
    @update:model-value="src = undefined"
  >
    <v-card
      v-if="src"
      @keydown.ctrl.z.prevent="undo"
      @keydown.meta.z.prevent="undo"
    >
      <v-card-title>Foto vervagen</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-2">
          Veeg met ingedrukte muisknop over gezichten en kentekens.
        </p>
        <v-alert v-if="hasError" type="error" variant="tonal">
          De foto kan niet worden geopend.
        </v-alert>
        <canvas
          v-show="!hasError"
          ref="canvas"
          class="photo"
          tabindex="0"
          aria-label="Foto om te vervagen"
          @pointerdown="startStroke"
          @pointermove="continueStroke"
          @pointerup="stroke = undefined"
          @pointercancel="stroke = undefined"
        />
      </v-card-text>
      <v-card-actions>
        <v-btn
          variant="text"
          prepend-icon="mdi-undo"
          :disabled="!strokes.length"
          @click="undo"
        >
          Ongedaan maken
        </v-btn>
        <v-spacer />
        <v-btn variant="text" @click="src = undefined">Annuleren</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :disabled="!strokes.length"
          @click="apply"
        >
          Toepassen
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
type Point = [x: number, y: number];

/** Het adres van de foto; leeg sluit het venster. */
const src = defineModel<string>("src");
const emit = defineEmits<{ blurred: [dataUrl: string] }>();

const canvas = useTemplateRef<HTMLCanvasElement>("canvas");
const strokes = ref<Point[][]>([]);
const stroke = ref<Point[]>();
const hasError = ref(false);
let photo: HTMLImageElement | undefined;
let blocks: CanvasPattern | undefined;

watch(canvas, async (element) => {
  strokes.value = [];
  stroke.value = undefined;
  hasError.value = false;
  if (!element || !src.value) return;
  try {
    const image = new Image();
    image.src = src.value;
    await image.decode();
    // Intussen gesloten, of een andere foto geopend.
    if (canvas.value !== element) return;
    photo = image;
    element.width = image.naturalWidth;
    element.height = image.naturalHeight;
    blocks = createBlocks(element, image);
    draw();
  } catch (error) {
    console.error("Failed to open image:", error);
    hasError.value = true;
  }
});

function longestSide({ width, height }: HTMLCanvasElement) {
  return Math.max(width, height);
}

/** De hele foto in grove blokken. Een veeg laat daar een deel van zien. */
function createBlocks(element: HTMLCanvasElement, image: HTMLImageElement) {
  const { width, height } = element;
  // Grof genoeg voor een gezicht of kenteken dat niet het hele beeld vult.
  const blockSize = Math.max(4, Math.round(longestSide(element) / 50));
  const small = document.createElement("canvas");
  small.width = Math.ceil(width / blockSize);
  small.height = Math.ceil(height / blockSize);
  const smallContext = small.getContext("2d")!;
  smallContext.imageSmoothingQuality = "high";
  smallContext.drawImage(image, 0, 0, small.width, small.height);

  const large = document.createElement("canvas");
  large.width = width;
  large.height = height;
  const largeContext = large.getContext("2d")!;
  largeContext.imageSmoothingEnabled = false;
  largeContext.drawImage(small, 0, 0, width, height);
  return largeContext.createPattern(large, "no-repeat")!;
}

function draw() {
  const context = canvas.value?.getContext("2d");
  if (!canvas.value || !context || !photo || !blocks) return;
  context.drawImage(photo, 0, 0);
  context.strokeStyle = blocks;
  context.lineWidth = longestSide(canvas.value) / 20;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const [start, ...points] of strokes.value) {
    if (!start) continue;
    context.beginPath();
    context.moveTo(...start);
    // Een lijn zonder lengte wordt niet getekend; zo geeft één klik een stip.
    context.lineTo(start[0] + 0.1, start[1]);
    for (const point of points) context.lineTo(...point);
    context.stroke();
  }
}

/** De plek in de foto; die is op het scherm meestal kleiner. */
function toPoint(event: PointerEvent): Point {
  const element = canvas.value!;
  const { left, top, width, height } = element.getBoundingClientRect();
  return [
    ((event.clientX - left) / width) * element.width,
    ((event.clientY - top) / height) * element.height,
  ];
}

function startStroke(event: PointerEvent) {
  if (!photo || event.button !== 0) return;
  // Zo loopt de veeg door als de muis even buiten de foto komt.
  canvas.value!.setPointerCapture(event.pointerId);
  strokes.value.push([toPoint(event)]);
  stroke.value = strokes.value.at(-1);
  draw();
}

function continueStroke(event: PointerEvent) {
  if (!stroke.value) return;
  stroke.value.push(toPoint(event));
  draw();
}

function undo() {
  strokes.value.pop();
  draw();
}

function apply() {
  emit("blurred", canvas.value!.toDataURL("image/jpeg", 0.85));
  src.value = undefined;
}
</script>

<style scoped>
.photo {
  display: block;
  max-width: 100%;
  max-height: 65vh;
  margin: 0 auto;
  cursor: crosshair;
  /* Anders scrolt een telefoon in plaats van te vegen. */
  touch-action: none;
}
</style>
