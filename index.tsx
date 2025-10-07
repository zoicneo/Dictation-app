/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
/* tslint:disable */

import {GoogleGenAI, Type} from '@google/genai';
import {marked} from 'marked';

const MODEL_NAME = 'gemini-2.5-flash';

interface AudioIntelligence {
  summary: string;
  speakers: string[];
  topics: string[];
  actionItems: string[];
  language: string;
}

interface Task {
  text: string;
  completed: boolean;
}

interface Citation {
  uri: string;
  title: string;
}

interface Note {
  id: string;
  title: string;
  rawTranscription: string;
  polishedNote: string;
  intelligence: AudioIntelligence | null;
  tasks: Task[];
  citations: Citation[] | null;
  formattedCitations: {[style: string]: string};
  timestamp: number;
  folderId: string | null;
  goal: string;
}

interface Folder {
  id: string;
  name: string;
  timestamp: number;
}

class VoiceNotesApp {
  private genAI: any;
  private mediaRecorder: MediaRecorder | null = null;
  private recordButton: HTMLButtonElement;
  private recordingStatus: HTMLDivElement;
  private rawTranscription: HTMLDivElement;
  private polishedNote: HTMLDivElement;
  private polishedNoteEditor: HTMLTextAreaElement;
  private polishedNotePreview: HTMLDivElement;
  private audioIntelligence: HTMLDivElement;
  private tasksContainer: HTMLDivElement;
  private newNoteSidebarButton: HTMLButtonElement;
  private newFolderButton: HTMLButtonElement;
  private saveButton: HTMLButtonElement;
  private themeToggleButton: HTMLButtonElement;
  private themeToggleIcon: HTMLElement;
  private notesList: HTMLUListElement;
  private audioChunks: Blob[] = [];
  private isRecording = false;
  private currentNote: Note | null = null;
  private stream: MediaStream | null = null;
  private editorTitle: HTMLDivElement;
  private hasAttemptedPermission = false;
  private searchInput: HTMLInputElement;
  private goalInput: HTMLInputElement;
  private autoSaveIntervalId: number | null = null;

  private tasksTabButton: HTMLButtonElement;
  private noteSourcesContainer: HTMLDivElement;
  private citationStyleSelector: HTMLSelectElement;
  private sourcesList: HTMLDivElement;

  private recordingInterface: HTMLDivElement;
  private liveRecordingTitle: HTMLDivElement;
  private liveWaveformCanvas: HTMLCanvasElement | null;
  private liveWaveformCtx: CanvasRenderingContext2D | null = null;
  private liveRecordingTimerDisplay: HTMLDivElement;
  private statusIndicatorDiv: HTMLDivElement | null;

  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private waveformDataArray: Uint8Array | null = null;
  private waveformDrawingId: number | null = null;
  private timerIntervalId: number | null = null;
  private recordingStartTime: number = 0;

  private notes: Note[] = [];
  private folders: Folder[] = [];
  private expandedFolders: Set<string> = new Set();
  private contextMenu: HTMLDivElement;
  private contextMenuTarget: {type: 'folder'; id: string} | null = null;

  private importButton: HTMLButtonElement;
  private exportButton: HTMLButtonElement;
  private importFileInput: HTMLInputElement;

  constructor() {
    this.genAI = new GoogleGenAI({apiKey: process.env.API_KEY});

    this.recordButton = document.getElementById(
      'recordButton',
    ) as HTMLButtonElement;
    this.recordingStatus = document.getElementById(
      'recordingStatus',
    ) as HTMLDivElement;
    this.rawTranscription = document.getElementById(
      'rawTranscription',
    ) as HTMLDivElement;
    this.polishedNote = document.getElementById(
      'polishedNote',
    ) as HTMLDivElement;
    this.polishedNoteEditor = document.getElementById(
      'polishedNoteEditor',
    ) as HTMLTextAreaElement;
    this.polishedNotePreview = document.getElementById(
      'polishedNotePreview',
    ) as HTMLDivElement;
    this.audioIntelligence = document.getElementById(
      'audioIntelligence',
    ) as HTMLDivElement;
    this.tasksContainer = document.getElementById(
        'tasksContainer'
    ) as HTMLDivElement;
    this.newNoteSidebarButton = document.getElementById(
      'newNoteSidebarButton',
    ) as HTMLButtonElement;
    this.newFolderButton = document.getElementById(
      'newFolderButton',
    ) as HTMLButtonElement;
    this.saveButton = document.getElementById('saveButton') as HTMLButtonElement;
    this.themeToggleButton = document.getElementById(
      'themeToggleButton',
    ) as HTMLButtonElement;
    this.themeToggleIcon = this.themeToggleButton.querySelector(
      'i',
    ) as HTMLElement;
    this.editorTitle = document.querySelector(
      '.editor-title',
    ) as HTMLDivElement;
    this.notesList = document.getElementById('notesList') as HTMLUListElement;
    this.searchInput = document.getElementById(
      'searchInput',
    ) as HTMLInputElement;
    this.goalInput = document.getElementById('goalInput') as HTMLInputElement;
    this.contextMenu = document.getElementById(
      'contextMenu',
    ) as HTMLDivElement;
    this.tasksTabButton = document.getElementById('tasksTabButton') as HTMLButtonElement;
    this.noteSourcesContainer = document.getElementById('noteSources') as HTMLDivElement;
    this.citationStyleSelector = document.getElementById('citationStyleSelector') as HTMLSelectElement;
    this.sourcesList = document.getElementById('sourcesList') as HTMLDivElement;
    this.importButton = document.getElementById('importButton') as HTMLButtonElement;
    this.exportButton = document.getElementById('exportButton') as HTMLButtonElement;
    this.importFileInput = document.getElementById('importFileInput') as HTMLInputElement;


    this.recordingInterface = document.querySelector(
      '.recording-interface',
    ) as HTMLDivElement;
    this.liveRecordingTitle = document.getElementById(
      'liveRecordingTitle',
    ) as HTMLDivElement;
    this.liveWaveformCanvas = document.getElementById(
      'liveWaveformCanvas',
    ) as HTMLCanvasElement;
    this.liveRecordingTimerDisplay = document.getElementById(
      'liveRecordingTimerDisplay',
    ) as HTMLDivElement;

    if (this.liveWaveformCanvas) {
      this.liveWaveformCtx = this.liveWaveformCanvas.getContext('2d');
    } else {
      console.warn(
        'Live waveform canvas element not found. Visualizer will not work.',
      );
    }

    if (this.recordingInterface) {
      this.statusIndicatorDiv = this.recordingInterface.querySelector(
        '.status-indicator',
      ) as HTMLDivElement;
    } else {
      console.warn('Recording interface element not found.');
      this.statusIndicatorDiv = null;
    }

    this.bindEventListeners();
    this.initTheme();
    this.loadNotesAndRender();
    this.startAutoSaveTimer();

    this.recordingStatus.textContent = 'Ready to record';
  }

  private bindEventListeners(): void {
    this.recordButton.addEventListener('click', () => this.toggleRecording());
    this.newNoteSidebarButton.addEventListener('click', () =>
      this.createNewNote(),
    );
    this.newFolderButton.addEventListener('click', () => this.createNewFolder());
    this.saveButton.addEventListener('click', () => this.saveCurrentNote());
    this.themeToggleButton.addEventListener('click', () => this.toggleTheme());
    window.addEventListener('resize', this.handleResize.bind(this));
    this.searchInput.addEventListener('input', () => this.renderNotesList());
    this.polishedNoteEditor.addEventListener('input', () => this.updateMarkdownPreview());
    this.importButton.addEventListener('click', () => this.importData());
    this.exportButton.addEventListener('click', () => this.exportData());
    this.importFileInput.addEventListener('change', (e) => this.handleFileImport(e));

    // Context Menu Listeners
    document.addEventListener('click', () => this.hideContextMenu());
    this.contextMenu.addEventListener('click', (e) =>
      this.handleContextMenuClick(e),
    );
    this.citationStyleSelector.addEventListener('change', () => {
        if (this.currentNote) {
            this.renderCitations(this.currentNote);
        }
    });
  }

  private async updateMarkdownPreview(): Promise<void> {
    if (!this.currentNote) return;
    const markdown = this.polishedNoteEditor.value;
    this.currentNote.polishedNote = markdown;
    let renderedHTML = await marked.parse(markdown) as string;

    // Link citations
    if (this.currentNote.citations && this.currentNote.citations.length > 0) {
        renderedHTML = renderedHTML.replace(/\[(\d+)\]/g, (match, number) => {
            const index = parseInt(number, 10) - 1;
            if (this.currentNote!.citations![index]) {
                return `<sup><a href="#citation-${number}" title="${this.currentNote!.citations![index].title}">${number}</a></sup>`;
            }
            return match;
        });
    }

    this.polishedNotePreview.innerHTML = renderedHTML;
  }

  private handleResize(): void {
    if (
      this.isRecording &&
      this.liveWaveformCanvas &&
      this.liveWaveformCanvas.style.display === 'block'
    ) {
      requestAnimationFrame(() => {
        this.setupCanvasDimensions();
      });
    }
  }

  private setupCanvasDimensions(): void {
    if (!this.liveWaveformCanvas || !this.liveWaveformCtx) return;

    const canvas = this.liveWaveformCanvas;
    const dpr = window.devicePixelRatio || 1;

    const rect = canvas.getBoundingClientRect();
    const cssWidth = rect.width;
    const cssHeight = rect.height;

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);

    this.liveWaveformCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private initTheme(): void {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light') {
      document.body.classList.add('light-mode');
      this.themeToggleIcon.classList.remove('fa-sun');
      this.themeToggleIcon.classList.add('fa-moon');
    } else {
      document.body.classList.remove('light-mode');
      this.themeToggleIcon.classList.remove('fa-moon');
      this.themeToggleIcon.classList.add('fa-sun');
    }
  }

  private toggleTheme(): void {
    document.body.classList.toggle('light-mode');
    if (document.body.classList.contains('light-mode')) {
      localStorage.setItem('theme', 'light');
      this.themeToggleIcon.classList.remove('fa-sun');
      this.themeToggleIcon.classList.add('fa-moon');
    } else {
      localStorage.setItem('theme', 'dark');
      this.themeToggleIcon.classList.remove('fa-moon');
      this.themeToggleIcon.classList.add('fa-sun');
    }
  }

  private async toggleRecording(): Promise<void> {
    if (!this.isRecording) {
      await this.startRecording();
    } else {
      await this.stopRecording();
    }
  }

  private setupAudioVisualizer(): void {
    if (!this.stream || this.audioContext) return;

    this.audioContext = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    const source = this.audioContext.createMediaStreamSource(this.stream);
    this.analyserNode = this.audioContext.createAnalyser();

    this.analyserNode.fftSize = 256;
    this.analyserNode.smoothingTimeConstant = 0.75;

    const bufferLength = this.analyserNode.frequencyBinCount;
    this.waveformDataArray = new Uint8Array(bufferLength);

    source.connect(this.analyserNode);
  }

  private drawLiveWaveform(): void {
    if (
      !this.analyserNode ||
      !this.waveformDataArray ||
      !this.liveWaveformCtx ||
      !this.liveWaveformCanvas ||
      !this.isRecording
    ) {
      if (this.waveformDrawingId) cancelAnimationFrame(this.waveformDrawingId);
      this.waveformDrawingId = null;
      return;
    }

    this.waveformDrawingId = requestAnimationFrame(() =>
      this.drawLiveWaveform(),
    );
    this.analyserNode.getByteFrequencyData(this.waveformDataArray);

    const ctx = this.liveWaveformCtx;
    const canvas = this.liveWaveformCanvas;

    const logicalWidth = canvas.clientWidth;
    const logicalHeight = canvas.clientHeight;

    ctx.clearRect(0, 0, logicalWidth, logicalHeight);

    const bufferLength = this.analyserNode.frequencyBinCount;
    const numBars = Math.floor(bufferLength * 0.5);

    if (numBars === 0) return;

    const totalBarPlusSpacingWidth = logicalWidth / numBars;
    const barWidth = Math.max(1, Math.floor(totalBarPlusSpacingWidth * 0.7));
    const barSpacing = Math.max(0, Math.floor(totalBarPlusSpacingWidth * 0.3));

    let x = 0;

    const recordingColor =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--color-recording')
        .trim() || '#ff3b30';
    ctx.fillStyle = recordingColor;

    for (let i = 0; i < numBars; i++) {
      if (x >= logicalWidth) break;

      const dataIndex = Math.floor(i * (bufferLength / numBars));
      const barHeightNormalized = this.waveformDataArray[dataIndex] / 255.0;
      let barHeight = barHeightNormalized * logicalHeight;

      if (barHeight < 1 && barHeight > 0) barHeight = 1;
      barHeight = Math.round(barHeight);

      const y = Math.round((logicalHeight - barHeight) / 2);

      ctx.fillRect(Math.floor(x), y, barWidth, barHeight);
      x += barWidth + barSpacing;
    }
  }

  private updateLiveTimer(): void {
    if (!this.isRecording || !this.liveRecordingTimerDisplay) return;
    const now = Date.now();
    const elapsedMs = now - this.recordingStartTime;

    const totalSeconds = Math.floor(elapsedMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const hundredths = Math.floor((elapsedMs % 1000) / 10);

    this.liveRecordingTimerDisplay.textContent = `${String(minutes).padStart(
      2,
      '0',
    )}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(
      2,
      '0',
    )}`;
  }

  private startLiveDisplay(): void {
    if (
      !this.recordingInterface ||
      !this.liveRecordingTitle ||
      !this.liveWaveformCanvas ||
      !this.liveRecordingTimerDisplay
    ) {
      console.warn(
        'One or more live display elements are missing. Cannot start live display.',
      );
      return;
    }

    this.recordingInterface.classList.add('is-live');
    this.liveRecordingTitle.style.display = 'block';
    this.liveWaveformCanvas.style.display = 'block';
    this.liveRecordingTimerDisplay.style.display = 'block';

    this.setupCanvasDimensions();

    if (this.statusIndicatorDiv) this.statusIndicatorDiv.style.display = 'none';

    const iconElement = this.recordButton.querySelector(
      '.record-button-inner i',
    ) as HTMLElement;
    if (iconElement) {
      iconElement.classList.remove('fa-microphone');
      iconElement.classList.add('fa-stop');
    }

    const currentTitle = this.editorTitle.textContent?.trim();
    const placeholder =
      this.editorTitle.getAttribute('placeholder') || 'Untitled Note';
    this.liveRecordingTitle.textContent =
      currentTitle && currentTitle !== placeholder
        ? currentTitle
        : 'New Recording';

    this.setupAudioVisualizer();
    this.drawLiveWaveform();

    this.recordingStartTime = Date.now();
    this.updateLiveTimer();
    if (this.timerIntervalId) clearInterval(this.timerIntervalId);
    this.timerIntervalId = window.setInterval(() => this.updateLiveTimer(), 50);
  }

  private stopLiveDisplay(): void {
    if (
      !this.recordingInterface ||
      !this.liveRecordingTitle ||
      !this.liveWaveformCanvas ||
      !this.liveRecordingTimerDisplay
    ) {
      if (this.recordingInterface)
        this.recordingInterface.classList.remove('is-live');
      return;
    }
    this.recordingInterface.classList.remove('is-live');
    this.liveRecordingTitle.style.display = 'none';
    this.liveWaveformCanvas.style.display = 'none';
    this.liveRecordingTimerDisplay.style.display = 'none';

    if (this.statusIndicatorDiv)
      this.statusIndicatorDiv.style.display = 'block';

    const iconElement = this.recordButton.querySelector(
      '.record-button-inner i',
    ) as HTMLElement;
    if (iconElement) {
      iconElement.classList.remove('fa-stop');
      iconElement.classList.add('fa-microphone');
    }

    if (this.waveformDrawingId) {
      cancelAnimationFrame(this.waveformDrawingId);
      this.waveformDrawingId = null;
    }
    if (this.timerIntervalId) {
      clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    if (this.liveWaveformCtx && this.liveWaveformCanvas) {
      this.liveWaveformCtx.clearRect(
        0,
        0,
        this.liveWaveformCanvas.width,
        this.liveWaveformCanvas.height,
      );
    }

    if (this.audioContext) {
      if (this.audioContext.state !== 'closed') {
        this.audioContext
          .close()
          .catch((e) => console.warn('Error closing audio context', e));
      }
      this.audioContext = null;
    }
    this.analyserNode = null;
    this.waveformDataArray = null;
  }

  private async startRecording(): Promise<void> {
    try {
      this.audioChunks = [];
      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }
      if (this.audioContext && this.audioContext.state !== 'closed') {
        await this.audioContext.close();
        this.audioContext = null;
      }

      this.recordingStatus.textContent = 'Requesting microphone access...';

      try {
        this.stream = await navigator.mediaDevices.getUserMedia({audio: true});
      } catch (err) {
        console.error('Failed with basic constraints:', err);
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      }

      try {
        this.mediaRecorder = new MediaRecorder(this.stream, {
          mimeType: 'audio/webm',
        });
      } catch (e) {
        console.error('audio/webm not supported, trying default:', e);
        this.mediaRecorder = new MediaRecorder(this.stream);
      }

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0)
          this.audioChunks.push(event.data);
      };

      this.mediaRecorder.onstop = () => {
        this.stopLiveDisplay();

        if (this.audioChunks.length > 0) {
          const audioBlob = new Blob(this.audioChunks, {
            type: this.mediaRecorder?.mimeType || 'audio/webm',
          });
          this.processAudio(audioBlob).catch((err) => {
            console.error('Error processing audio:', err);
            this.recordingStatus.textContent = 'Error processing recording';
          });
        } else {
          this.recordingStatus.textContent =
            'No audio data captured. Please try again.';
        }

        if (this.stream) {
          this.stream.getTracks().forEach((track) => {
            track.stop();
          });
          this.stream = null;
        }
      };

      this.mediaRecorder.start();
      this.isRecording = true;

      this.recordButton.classList.add('recording');
      this.recordButton.setAttribute('title', 'Stop Recording');

      this.startLiveDisplay();
    } catch (error) {
      console.error('Error starting recording:', error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const errorName = error instanceof Error ? error.name : 'Unknown';

      if (
        errorName === 'NotAllowedError' ||
        errorName === 'PermissionDeniedError'
      ) {
        this.recordingStatus.textContent =
          'Microphone permission denied. Please check browser settings and reload page.';
      } else if (
        errorName === 'NotFoundError' ||
        (errorName === 'DOMException' &&
          errorMessage.includes('Requested device not found'))
      ) {
        this.recordingStatus.textContent =
          'No microphone found. Please connect a microphone.';
      } else if (
        errorName === 'NotReadableError' ||
        errorName === 'AbortError' ||
        (errorName === 'DOMException' &&
          errorMessage.includes('Failed to allocate audiosource'))
      ) {
        this.recordingStatus.textContent =
          'Cannot access microphone. It may be in use by another application.';
      } else {
        this.recordingStatus.textContent = `Error: ${errorMessage}`;
      }

      this.isRecording = false;
      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }
      this.recordButton.classList.remove('recording');
      this.recordButton.setAttribute('title', 'Start Recording');
      this.stopLiveDisplay();
    }
  }

  private async stopRecording(): Promise<void> {
    if (this.mediaRecorder && this.isRecording) {
      try {
        this.mediaRecorder.stop();
      } catch (e) {
        console.error('Error stopping MediaRecorder:', e);
        this.stopLiveDisplay();
      }

      this.isRecording = false;

      this.recordButton.classList.remove('recording');
      this.recordButton.setAttribute('title', 'Start Recording');
      this.recordingStatus.textContent = 'Processing audio...';
    } else {
      if (!this.isRecording) this.stopLiveDisplay();
    }
  }

  private async processAudio(audioBlob: Blob): Promise<void> {
    if (audioBlob.size === 0) {
      this.recordingStatus.textContent =
        'No audio data captured. Please try again.';
      return;
    }

    try {
      URL.createObjectURL(audioBlob);

      this.recordingStatus.textContent = 'Converting audio...';

      const reader = new FileReader();
      const readResult = new Promise<string>((resolve, reject) => {
        reader.onloadend = () => {
          try {
            const base64data = reader.result as string;
            const base64Audio = base64data.split(',')[1];
            resolve(base64Audio);
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(reader.error);
      });
      reader.readAsDataURL(audioBlob);
      const base64Audio = await readResult;

      if (!base64Audio) throw new Error('Failed to convert audio to base64');

      const mimeType = this.mediaRecorder?.mimeType || 'audio/webm';
      await this.analyzeAudio(base64Audio, mimeType);
    } catch (error) {
      console.error('Error in processAudio:', error);
      this.recordingStatus.textContent =
        'Error processing recording. Please try again.';
    }
  }

  private async analyzeAudio(
    base64Audio: string,
    mimeType: string,
  ): Promise<void> {
    try {
      this.recordingStatus.textContent = 'Analyzing audio...';

      const contents = [
        {
          text: `Analyze this audio and provide a structured JSON output.
1.  **transcription**: Transcribe the audio. Identify and label different speakers (e.g., "Speaker 1", "Speaker 2").
2.  **summary**: Provide a concise summary of the conversation.
3.  **speakers**: List the identified speakers.
4.  **topics**: List the key topics discussed.
5.  **actionItems**: Extract any action items mentioned.
6.  **language**: Identify the primary language spoken.
If any section is not applicable, use an empty string or empty array.`,
        },
        {inlineData: {mimeType: mimeType, data: base64Audio}},
      ];

      const schema = {
        type: Type.OBJECT,
        properties: {
          transcription: {type: Type.STRING},
          summary: {type: Type.STRING},
          speakers: {type: Type.ARRAY, items: {type: Type.STRING}},
          topics: {type: Type.ARRAY, items: {type: Type.STRING}},
          actionItems: {type: Type.ARRAY, items: {type: Type.STRING}},
          language: {type: Type.STRING},
        },
      };

      const response = await this.genAI.models.generateContent({
        model: MODEL_NAME,
        contents: contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });

      const result = JSON.parse(response.text);
      const transcriptionText = result.transcription || '';
      const intelligenceData: AudioIntelligence = {
        summary: result.summary || '',
        speakers: result.speakers || [],
        topics: result.topics || [],
        actionItems: result.actionItems || [],
        language: result.language || 'Unknown',
      };
      const tasks: Task[] = (result.actionItems || []).map((text: string) => ({ text, completed: false }));


      if (this.currentNote) {
        this.currentNote.rawTranscription = transcriptionText;
        this.currentNote.intelligence = intelligenceData;
        this.currentNote.tasks = tasks;
        this.displayNote(this.currentNote);
      }

      if (transcriptionText) {
        this.recordingStatus.textContent =
          'Analysis complete. Polishing note...';
        await this.getPolishedNote();
      } else {
        this.recordingStatus.textContent =
          'Analysis failed or returned empty.';
        this.polishedNoteEditor.value = '';
        this.updateMarkdownPreview();
        this.rawTranscription.textContent =
          this.rawTranscription.getAttribute('placeholder');
        this.rawTranscription.classList.add('placeholder-active');
      }
    } catch (error) {
      console.error('Error analyzing audio:', error);
      this.recordingStatus.textContent =
        'Error analyzing audio. Please try again.';
      this.polishedNoteEditor.value = `*Error during analysis: ${
        error instanceof Error ? error.message : String(error)
      }*`;
       this.updateMarkdownPreview();
    }
  }

  private async getPolishedNote(): Promise<void> {
    try {
      if (
        !this.currentNote?.rawTranscription ||
        this.currentNote.rawTranscription.trim() === ''
      ) {
        this.recordingStatus.textContent = 'No transcription to polish';
        this.polishedNoteEditor.value = '';
        await this.updateMarkdownPreview();
        return;
      }

      this.recordingStatus.textContent = 'Polishing note...';
      const transcription = this.currentNote.rawTranscription;
      const goal = this.currentNote?.goal;
      let prompt = '';

      if (goal) {
        prompt = `Based on the user's goal, transform the following raw transcription into the desired document.
Ground your response on Google Search to ensure accuracy. When you use a source, add an inline citation marker like [1], [2], etc., corresponding to the sources.

**Goal:** "${goal}"

**Raw Transcription:**
${transcription}

---

Produce only the final document based on the goal. Do not add any extra commentary. Ensure the output is well-structured, clear, and formatted with Markdown.`;
      } else {
        prompt = `Take this raw, speaker-labeled transcription and create a polished, well-formatted note.
It should be clear, concise, and easy to read.
- Rewrite sentences for clarity and flow.
- Remove filler words (um, uh, like), repetitions, and false starts.
- Structure the content logically.
- Format lists, bullet points, and key takeaways using markdown.
- Ground the information using Google Search. When you use a source, add an inline citation marker like [1], [2], etc.

Raw transcription:
${transcription}`;
      }

      const response = await this.genAI.models.generateContent({
        model: MODEL_NAME,
        contents: [{text: prompt}],
        config: {
          tools: [{googleSearch: {}}],
        },
      });

      const polishedText = response.text;
      const groundingChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const citations: Citation[] = groundingChunks.map((chunk: any) => ({
        uri: chunk.web.uri,
        title: chunk.web.title,
      }));

      if (this.currentNote) {
        this.currentNote.polishedNote = polishedText || '';
        this.currentNote.citations = citations;
        this.currentNote.formattedCitations = {}; // Clear cache
      }

      if (polishedText) {
        this.polishedNoteEditor.value = polishedText;
        await this.updateMarkdownPreview();
        this.displayNote(this.currentNote!);

        let noteTitleSet = false;
        const lines = polishedText.split('\n').map((l) => l.trim());

        for (const line of lines) {
          if (line.startsWith('#')) {
            const title = line.replace(/^#+\s+/, '').trim();
            if (this.editorTitle && title) {
              this.editorTitle.textContent = title;
              this.editorTitle.classList.remove('placeholder-active');
              noteTitleSet = true;
              break;
            }
          }
        }

        if (!noteTitleSet && this.editorTitle) {
          for (const line of lines) {
            if (line.length > 0) {
              let potentialTitle = line.replace(
                /^[\*_\`#\->\s\[\]\(.\d)]+/,
                '',
              );
              potentialTitle = potentialTitle.replace(/[\*_\`#]+$/, '');
              potentialTitle = potentialTitle.trim();

              if (potentialTitle.length > 3) {
                const maxLength = 60;
                this.editorTitle.textContent =
                  potentialTitle.substring(0, maxLength) +
                  (potentialTitle.length > maxLength ? '...' : '');
                this.editorTitle.classList.remove('placeholder-active');
                noteTitleSet = true;
                break;
              }
            }
          }
        }
        this.recordingStatus.textContent =
          'Note polished. Ready for next recording.';
      } else {
        this.recordingStatus.textContent =
          'Polishing failed or returned empty.';
        this.polishedNoteEditor.value =
          '*Polishing returned empty. Raw transcription is available.*';
        await this.updateMarkdownPreview();
      }
    } catch (error) {
      console.error('Error polishing note:', error);
      this.recordingStatus.textContent =
        'Error polishing note. Please try again.';
      this.polishedNoteEditor.value = `*Error during polishing: ${
        error instanceof Error ? error.message : String(error)
      }*`;
      await this.updateMarkdownPreview();
    }
  }


  private updateNoteFromDOM(): void {
    if (!this.currentNote) return;

    const titleText = this.editorTitle.textContent?.trim() || '';
    const titlePlaceholder =
      this.editorTitle.getAttribute('placeholder') || 'Untitled Note';
    this.currentNote.title =
      titleText === titlePlaceholder || titleText === ''
        ? 'Untitled Note'
        : titleText;

    this.currentNote.goal = this.goalInput.value.trim();

    const rawText = this.rawTranscription.textContent?.trim() || '';
    const rawPlaceholder =
      this.rawTranscription.getAttribute('placeholder') || '';
    this.currentNote.rawTranscription =
      rawText === rawPlaceholder || rawText === '' ? '' : rawText;

    this.currentNote.polishedNote = this.polishedNoteEditor.value;
  }

  private saveNotesAndFolders(): void {
    localStorage.setItem('voice_notes', JSON.stringify(this.notes));
    localStorage.setItem('voice_notes_folders', JSON.stringify(this.folders));
    this.renderNotesList();
  }

  private saveCurrentNote(): void {
    if (!this.currentNote) {
      this.recordingStatus.textContent = 'No active note to save.';
      return;
    }
    this.updateNoteFromDOM();
    this.currentNote.timestamp = Date.now();

    const noteIndex = this.notes.findIndex(
      (note) => note.id === this.currentNote!.id,
    );

    if (noteIndex > -1) {
      this.notes[noteIndex] = this.currentNote;
    } else {
      this.notes.push(this.currentNote);
    }

    this.saveNotesAndFolders();

    this.recordingStatus.textContent = 'Note saved!';
    setTimeout(() => {
      if (this.recordingStatus.textContent === 'Note saved!') {
        this.recordingStatus.textContent = this.isRecording
          ? 'Recording...'
          : 'Ready to record';
      }
    }, 2000);
  }

  private autoSaveCurrentNote(): void {
    if (!this.currentNote) {
      return;
    }

    this.updateNoteFromDOM();

    if (this.isNoteEmpty(this.currentNote)) {
      return;
    }

    this.currentNote.timestamp = Date.now();

    const noteIndex = this.notes.findIndex(
      (note) => note.id === this.currentNote!.id,
    );

    if (noteIndex > -1) {
      this.notes[noteIndex] = this.currentNote;
    } else {
      this.notes.push(this.currentNote);
    }

    this.saveNotesAndFolders();
  }

  private startAutoSaveTimer(): void {
    this.stopAutoSaveTimer();
    this.autoSaveIntervalId = window.setInterval(() => {
      this.autoSaveCurrentNote();
    }, 30000);
  }

  private stopAutoSaveTimer(): void {
    if (this.autoSaveIntervalId) {
      clearInterval(this.autoSaveIntervalId);
      this.autoSaveIntervalId = null;
    }
  }

  private loadNotesAndRender(): void {
    this.notes = JSON.parse(localStorage.getItem('voice_notes') || '[]');
    this.folders = JSON.parse(
      localStorage.getItem('voice_notes_folders') || '[]',
    );

    if (this.notes.length > 0) {
      this.notes.sort((a, b) => b.timestamp - a.timestamp);
      this.currentNote = this.notes[0];
      this.displayNote(this.currentNote);
    } else {
      this.createNewNote(false);
    }
    this.renderNotesList();
  }

  private loadNoteById(id: string): void {
    const noteToLoad = this.notes.find((note) => note.id === id);
    if (noteToLoad) {
      this.currentNote = noteToLoad;
      this.displayNote(this.currentNote);
      this.renderNotesList();
      this.startAutoSaveTimer();
    }
  }

  private renderNotesList(): void {
    const searchQuery = this.searchInput.value.toLowerCase().trim();
    let filteredNotes = this.notes;
    let filteredFolders = this.folders;

    if (searchQuery) {
      const noteIdsToShow = new Set<string>();
      const folderIdsToShow = new Set<string>();

      this.notes.forEach((note) => {
        const titleMatch = note.title.toLowerCase().includes(searchQuery);
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = note.polishedNote;
        const polishedMatch = (
          tempDiv.textContent || ''
        ).toLowerCase().includes(searchQuery);
        const rawMatch =
          note.rawTranscription.toLowerCase().includes(searchQuery);

        if (titleMatch || polishedMatch || rawMatch) {
          noteIdsToShow.add(note.id);
          if (note.folderId) {
            folderIdsToShow.add(note.folderId);
          }
        }
      });
      filteredNotes = this.notes.filter((note) => noteIdsToShow.has(note.id));
      filteredFolders = this.folders.filter((folder) =>
        folderIdsToShow.has(folder.id),
      );
    }

    filteredFolders.sort((a, b) => a.name.localeCompare(b.name));
    filteredNotes.sort((a, b) => b.timestamp - a.timestamp);

    this.notesList.innerHTML = '';

    if (
      filteredFolders.length === 0 &&
      filteredNotes.filter((n) => !n.folderId).length === 0 &&
      searchQuery
    ) {
      const li = document.createElement('li');
      li.className = 'no-results-item';
      li.textContent = 'No results found.';
      this.notesList.appendChild(li);
      return;
    }

    filteredFolders.forEach((folder) => {
      const folderLi = this.createFolderElement(folder, filteredNotes);
      this.notesList.appendChild(folderLi);
    });

    filteredNotes
      .filter((note) => !note.folderId)
      .forEach((note) => {
        const noteLi = this.createNoteElement(note);
        noteLi.classList.add('root-note');
        this.notesList.appendChild(noteLi);
      });
  }

  private createFolderElement(folder: Folder, allNotes: Note[]): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'folder-item';
    li.dataset.folderId = folder.id;

    const isExpanded = this.expandedFolders.has(folder.id);
    if (isExpanded) {
      li.classList.add('expanded');
    }

    const header = document.createElement('div');
    header.className = 'folder-item-header';
    header.innerHTML = `
      <i class="fas fa-chevron-right folder-toggle-icon"></i>
      <i class="fas fa-folder folder-icon"></i>
    `;
    const nameInput = document.createElement('input');
    nameInput.className = 'folder-name-input';
    nameInput.value = folder.name;
    nameInput.setAttribute('readonly', 'true');

    header.appendChild(nameInput);
    li.appendChild(header);

    header.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target !== nameInput) {
        this.toggleFolder(folder.id);
      }
    });

    header.addEventListener('contextmenu', (e) =>
      this.showContextMenu(e, 'folder', folder.id),
    );

    nameInput.addEventListener('dblclick', () => {
      nameInput.removeAttribute('readonly');
      nameInput.focus();
      nameInput.select();
    });

    nameInput.addEventListener('blur', () => {
      nameInput.setAttribute('readonly', 'true');
      this.renameFolder(folder.id, nameInput.value);
    });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        nameInput.blur();
      }
    });

    // Drag and Drop listeners
    li.addEventListener('dragover', this.handleDragOver.bind(this));
    li.addEventListener('dragleave', (e) =>
      (e.currentTarget as HTMLElement).classList.remove('drag-over'),
    );
    li.addEventListener('drop', (e) => this.handleNoteDrop(e, folder.id));

    if (isExpanded) {
      const notesInFolder = allNotes.filter(
        (note) => note.folderId === folder.id,
      );
      notesInFolder.forEach((note) => {
        const noteLi = this.createNoteElement(note);
        li.appendChild(noteLi);
      });
    }

    return li;
  }

  private createNoteElement(note: Note): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'note-item';
    li.dataset.noteId = note.id;
    li.draggable = true;

    if (this.currentNote && note.id === this.currentNote.id) {
      li.classList.add('active');
    }

    li.innerHTML = `
      <div class="note-item-title">${
        note.title || 'Untitled Note'
      }</div>
      <div class="note-item-timestamp">${new Date(
        note.timestamp,
      ).toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
      })}</div>
    `;

    li.addEventListener('click', () => this.loadNoteById(note.id));
    li.addEventListener('dragstart', (e) => this.handleNoteDragStart(e, note.id));
    return li;
  }

  private handleNoteDragStart(event: DragEvent, noteId: string): void {
    event.dataTransfer!.setData('text/plain', noteId);
    event.dataTransfer!.effectAllowed = 'move';
  }

  private handleDragOver(event: DragEvent): void {
    event.preventDefault();
    (event.currentTarget as HTMLElement).classList.add('drag-over');
  }

  private handleNoteDrop(event: DragEvent, folderId: string | null): void {
    event.preventDefault();
    (event.currentTarget as HTMLElement).classList.remove('drag-over');
    const noteId = event.dataTransfer!.getData('text/plain');
    const note = this.notes.find((n) => n.id === noteId);
    if (note && note.folderId !== folderId) {
      note.folderId = folderId;
      this.saveNotesAndFolders();
    }
  }

  private displayNote(note: Note): void {
    const titlePlaceholder =
      this.editorTitle.getAttribute('placeholder') || 'Untitled Note';
    this.editorTitle.textContent = note.title;
    if (
      note.title !== 'Untitled Note' &&
      note.title.trim() !== '' &&
      note.title.trim() !== titlePlaceholder
    ) {
      this.editorTitle.classList.remove('placeholder-active');
    } else {
      this.editorTitle.textContent = titlePlaceholder;
      this.editorTitle.classList.add('placeholder-active');
    }

    this.goalInput.value = note.goal || '';

    const rawPlaceholder =
      this.rawTranscription.getAttribute('placeholder') || '';
    this.rawTranscription.textContent = note.rawTranscription;
    if (note.rawTranscription && note.rawTranscription.trim()) {
      this.rawTranscription.classList.remove('placeholder-active');
    } else {
      this.rawTranscription.textContent = rawPlaceholder;
      this.rawTranscription.classList.add('placeholder-active');
    }

    this.polishedNoteEditor.value = note.polishedNote || '';
    this.updateMarkdownPreview();


    const intelligencePlaceholder =
      this.audioIntelligence.getAttribute('placeholder') || '';
    if (note.intelligence) {
      this.audioIntelligence.innerHTML = this.renderIntelligence(
        note.intelligence,
      );
      this.audioIntelligence.classList.remove('placeholder-active');
    } else {
      this.audioIntelligence.innerHTML = intelligencePlaceholder;
      this.audioIntelligence.classList.add('placeholder-active');
    }
    
    this.renderTasks(note.tasks || []);
    this.renderCitations(note);
  }

  private renderIntelligence(data: AudioIntelligence): string {
    const renderList = (items: string[]) => {
      if (!items || items.length === 0) return '<li>None identified.</li>';
      return items.map((item) => `<li>${item}</li>`).join('');
    };

    return `
      <div class="intelligence-section">
          <h3>Summary</h3>
          <p>${data.summary || 'No summary available.'}</p>
      </div>
      <div class="intelligence-section">
          <h3>Language</h3>
          <p>${data.language || 'Not identified.'}</p>
      </div>
      <div class="intelligence-section">
          <h3>Speakers</h3>
          <ul>${renderList(data.speakers)}</ul>
      </div>
      <div class="intelligence-section">
          <h3>Key Topics</h3>
          <ul>${renderList(data.topics)}</ul>
      </div>
  `;
  }
  
  private renderTasks(tasks: Task[]): void {
    if (tasks && tasks.length > 0) {
        this.tasksTabButton.classList.remove('hidden');
    } else {
        this.tasksTabButton.classList.add('hidden');
    }

    if (!tasks || tasks.length === 0) {
        this.tasksContainer.innerHTML = `<p>${this.tasksContainer.getAttribute('placeholder')}</p>`;
        return;
    }
    
    const ul = document.createElement('ul');
    ul.className = 'task-list';

    tasks.forEach((task, index) => {
        const li = document.createElement('li');
        li.className = 'task-item';
        if (task.completed) {
            li.classList.add('completed');
        }

        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = task.completed;
        checkbox.dataset.taskIndex = index.toString();
        
        checkbox.addEventListener('change', (e) => {
            const target = e.target as HTMLInputElement;
            const taskIndex = parseInt(target.dataset.taskIndex!, 10);
            if (this.currentNote && this.currentNote.tasks[taskIndex]) {
                this.currentNote.tasks[taskIndex].completed = target.checked;
                this.renderTasks(this.currentNote.tasks); // Re-render for style update
                this.autoSaveCurrentNote(); // Save change
            }
        });
        
        const span = document.createElement('span');
        span.textContent = task.text;

        label.appendChild(checkbox);
        label.appendChild(span);
        li.appendChild(label);
        ul.appendChild(li);
    });

    this.tasksContainer.innerHTML = '';
    this.tasksContainer.appendChild(ul);
}


    private async renderCitations(note: Note): Promise<void> {
        const activeTab = document.querySelector('.tab-button.active')?.getAttribute('data-tab');
        if (!note.citations || note.citations.length === 0 || activeTab !== 'note') {
            this.noteSourcesContainer.classList.add('hidden');
            return;
        }

        this.noteSourcesContainer.classList.remove('hidden');
        const style = this.citationStyleSelector.value;

        if (note.formattedCitations && note.formattedCitations[style]) {
            this.sourcesList.innerHTML = note.formattedCitations[style];
            return;
        }

        this.sourcesList.innerHTML = '<p>Generating citations...</p>';

        try {
            const formattedHTML = await this.generateFormattedCitations(note.citations, style);
            if (this.currentNote && this.currentNote.id === note.id) {
                if (!this.currentNote.formattedCitations) {
                    this.currentNote.formattedCitations = {};
                }
                this.currentNote.formattedCitations[style] = formattedHTML;
                this.sourcesList.innerHTML = formattedHTML;
                this.autoSaveCurrentNote();
            }
        } catch (error) {
            console.error('Failed to generate citations:', error);
            this.sourcesList.innerHTML = '<p>Error generating citations.</p>';
        }
    }
    
    private async generateFormattedCitations(citations: Citation[], style: string): Promise<string> {
        if (!citations || citations.length === 0) return '';
        const prompt = `Please format the following sources in ${style} style. List them in a numbered list using markdown. Each source is given as a title and a URI. Make the title a hyperlink to the URI.

${citations.map((c, i) => `${i + 1}. Title: ${c.title}\n   URI: ${c.uri}`).join('\n\n')}`;
        
        const response = await this.genAI.models.generateContent({
            model: MODEL_NAME,
            contents: [{text: prompt}],
        });
        
        return await marked.parse(response.text) as string;
    }


  private isNoteEmpty(note: Note): boolean {
    const isTitleDefault =
      note.title === 'Untitled Note' || note.title.trim() === '';
    const isContentEmpty =
      note.rawTranscription.trim() === '' && note.polishedNote.trim() === '';
    const isIntelligenceEmpty = !note.intelligence;
    const isGoalEmpty = note.goal.trim() === '';
    const haveTasks = (note.tasks || []).length > 0;
    return (
      isTitleDefault &&
      isContentEmpty &&
      isIntelligenceEmpty &&
      isGoalEmpty &&
      !haveTasks
    );
  }

  private createNewNote(addToStorage = true): void {
    this.currentNote = {
      id: `note_${Date.now()}`,
      title: 'Untitled Note',
      rawTranscription: '',
      polishedNote: '',
      intelligence: null,
      tasks: [],
      citations: null,
      formattedCitations: {},
      timestamp: Date.now(),
      folderId: null,
      goal: '',
    };

    if (addToStorage) {
      this.notes = this.notes.filter((note) => !this.isNoteEmpty(note));
      this.notes.push(this.currentNote);
      this.saveNotesAndFolders();
    }

    this.displayNote(this.currentNote);
    this.renderNotesList();
    this.recordingStatus.textContent = 'Ready to record';

    if (this.isRecording) {
      this.mediaRecorder?.stop();
      this.isRecording = false;
      this.recordButton.classList.remove('recording');
    } else {
      this.stopLiveDisplay();
    }
    this.startAutoSaveTimer();
  }

  private createNewFolder(): void {
    const folderName = prompt('Enter folder name:', 'New Folder');
    if (folderName) {
      const newFolder: Folder = {
        id: `folder_${Date.now()}`,
        name: folderName,
        timestamp: Date.now(),
      };
      this.folders.push(newFolder);
      this.expandedFolders.add(newFolder.id);
      this.saveNotesAndFolders();
    }
  }

  private toggleFolder(folderId: string): void {
    if (this.expandedFolders.has(folderId)) {
      this.expandedFolders.delete(folderId);
    } else {
      this.expandedFolders.add(folderId);
    }
    this.renderNotesList();
  }

  private renameFolder(folderId: string, newName: string): void {
    const folder = this.folders.find((f) => f.id === folderId);
    if (folder && folder.name !== newName && newName.trim() !== '') {
      folder.name = newName.trim();
      this.saveNotesAndFolders();
    } else {
      this.renderNotesList();
    }
  }

  private deleteFolder(folderId: string): void {
    const notesInFolder = this.notes.some((note) => note.folderId === folderId);
    if (notesInFolder) {
      alert(
        'Cannot delete folder. Please move or delete all notes from this folder first.',
      );
      return;
    }
    if (confirm('Are you sure you want to delete this empty folder?')) {
      this.folders = this.folders.filter((f) => f.id !== folderId);
      this.saveNotesAndFolders();
    }
  }

  private showContextMenu(
    event: MouseEvent,
    type: 'folder',
    id: string,
  ): void {
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuTarget = {type, id};
    this.contextMenu.style.display = 'block';
    this.contextMenu.style.left = `${event.clientX}px`;
    this.contextMenu.style.top = `${event.clientY}px`;
  }

  private hideContextMenu(): void {
    this.contextMenu.style.display = 'none';
    this.contextMenuTarget = null;
  }

  private handleContextMenuClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const action = target.dataset.action;
    if (!action || !this.contextMenuTarget) return;

    if (this.contextMenuTarget.type === 'folder') {
      const folderId = this.contextMenuTarget.id;
      switch (action) {
        case 'rename':
          const folderElement = this.notesList.querySelector(
            `.folder-item[data-folder-id="${folderId}"] .folder-name-input`,
          ) as HTMLInputElement;
          if (folderElement) {
            folderElement.removeAttribute('readonly');
            folderElement.focus();
            folderElement.select();
          }
          break;
        case 'delete':
          this.deleteFolder(folderId);
          break;
      }
    }
    this.hideContextMenu();
  }

  private exportData(): void {
    try {
      const backup = {
        notes: this.notes,
        folders: this.folders,
      };
      const jsonString = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voicenotes_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.recordingStatus.textContent = 'Data exported successfully.';
    } catch (error) {
      console.error('Export failed:', error);
      this.recordingStatus.textContent = 'Error exporting data.';
    }
  }

  private importData(): void {
      this.importFileInput.click();
  }

  private handleFileImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) {
        return;
    }

    const file = input.files[0];

    if (!confirm('Are you sure you want to import this file? This will overwrite all current notes and folders. This action cannot be undone.')) {
        input.value = ''; // Reset input
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const text = e.target?.result as string;
            const data = JSON.parse(text);

            // Basic validation
            if (!data || !Array.isArray(data.notes) || !Array.isArray(data.folders)) {
                throw new Error('Invalid backup file format.');
            }

            this.notes = data.notes;
            this.folders = data.folders;

            this.saveNotesAndFolders();
            this.loadNotesAndRender();

            this.recordingStatus.textContent = 'Import successful!';
            setTimeout(() => {
                if (this.recordingStatus.textContent === 'Import successful!') {
                    this.recordingStatus.textContent = 'Ready to record';
                }
            }, 3000);

        } catch (error) {
            console.error('Import failed:', error);
            const errorMessage = error instanceof Error ? error.message : 'Unknown error';
            alert(`Import failed: ${errorMessage}`);
            this.recordingStatus.textContent = 'Import failed.';
        } finally {
            input.value = ''; // Reset input so change event fires again
        }
    };

    reader.onerror = () => {
        alert('Failed to read the file.');
        this.recordingStatus.textContent = 'Error reading file.';
        input.value = '';
    };

    reader.readAsText(file);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new VoiceNotesApp();

  document
    .querySelectorAll<HTMLElement>('[contenteditable][placeholder]')
    .forEach((el) => {
      const placeholder = el.getAttribute('placeholder')!;

      function updatePlaceholderState() {
        const currentText = (
          el.id === 'polishedNote' ? el.innerText : el.textContent
        )?.trim();

        if (currentText === '' || currentText === placeholder) {
          if (el.id === 'polishedNote' && currentText === '') {
            el.innerHTML = placeholder;
          } else if (currentText === '') {
            el.textContent = placeholder;
          }
          el.classList.add('placeholder-active');
        } else {
          el.classList.remove('placeholder-active');
        }
      }

      updatePlaceholderState();

      el.addEventListener('focus', function () {
        const currentText = (
          this.id === 'polishedNote' ? this.innerText : this.textContent
        )?.trim();
        if (currentText === placeholder) {
          if (this.id === 'polishedNote') this.innerHTML = '';
          else this.textContent = '';
          this.classList.remove('placeholder-active');
        }
      });

      el.addEventListener('blur', function () {
        updatePlaceholderState();
      });
    });
});

export {};