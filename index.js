import { csvParse, autoType } from "https://cdn.jsdelivr.net/npm/d3-dsv/+esm";

const response = await fetch("./data/example.csv");
const dataset = csvParse(await response.text(), autoType);

/** Loads flashcard progress from local storage if available. */
function loadProgress() {
	const stored = localStorage.getItem("flashcardProgress");
	return stored ? JSON.parse(stored) : {};
}

/** Saves the current progress back to local storage. */
function saveProgress(progress) {
	localStorage.setItem("flashcardProgress", JSON.stringify(progress));
}

// Sorts the flashcards by their due date to prioritise learning.
const progressData = loadProgress();
const cards = dataset
	.sort((a, b) => {
		// Put cards without a dueDate at the last
		const dateA = progressData[a.ID]?.dueDate ? new Date(progressData[a.ID].dueDate) : Infinity;
		const dateB = progressData[b.ID]?.dueDate ? new Date(progressData[b.ID].dueDate) : Infinity;
		return dateA - dateB;
	});

let currentIndex = 0;

/** Creates a table row for each card, allowing quick navigation. */
function initEntries() {
	const entriesBody = document.getElementById("entries-body");
    entriesBody.innerHTML = "";
    
	// Build table rows
	for (const [index, card] of cards.entries()) {
		const row = document.createElement("tr");
		row.addEventListener("click", () => {
			currentIndex = index;
			renderCard();
		});
		const cellId = document.createElement("td");
		cellId.textContent = card.ID;
		const cellWord = document.createElement("td");
		cellWord.textContent = card.English;
		const cellDue = document.createElement("td");
		cellDue.textContent = progressData[card.ID]?.dueDate ?? "Unseen"; // If the card has not been learnt before, mark it as "Unseen"

		row.appendChild(cellId);
		row.appendChild(cellWord);
		row.appendChild(cellDue);
		entriesBody.appendChild(row);
	}
}

/** Updates highlighted row and due dates each time we render or change data. */
function updateEntries() {
	// Update row highlight and due dates
	for (const [index, card] of cards.entries()) {
		const row = document.getElementById("entries-body").children[index];
		row.classList.toggle("row-highlight", index === currentIndex);

		const cellDue = row.children[row.childElementCount - 1];
		const dueDateString = progressData[card.ID]?.dueDate;
		if (dueDateString) {
			cellDue.textContent = dueDateString;
			// If the due date is earlier than today, mark it as overdue
			const dueDate = new Date(dueDateString);
			const today = new Date();
			cellDue.classList.toggle("overdue-date", dueDate.setHours(0, 0, 0, 0) < today.setHours(0, 0, 0, 0));
		} else {
			cellDue.textContent = "Unseen";
			cellDue.classList.remove("overdue-date");
		}
	}
}

// Helper to determine semantic color based on POS
function getSemanticColorClass(posText) {
	// Normalize
	const lower = posText.toLowerCase();
	if (lower.includes("verb") || lower.includes("action")) return "var(--semantic-action)";
	if (lower.includes("noun") || lower.includes("object")) return "var(--semantic-object)";
	if (lower.includes("adjective") || lower.includes("describe")) return "var(--semantic-describe)";
	if (lower.includes("adverb") || lower.includes("modify")) return "var(--semantic-modify)";
	if (lower.includes("conjunction") || lower.includes("connect")) return "var(--semantic-connect)";
	return "var(--neutral-10)";
}

const transitionHalfDuration = parseFloat(getComputedStyle(document.getElementById("card-inner")).transitionDuration) * 1000 / 2;

/** Renders the current card on both front and back. */
function renderCard() {
	// Reset flashcard to the front side
	document.getElementById("card-inner").dataset.side = "front";

	const currentCard = cards[currentIndex];

	// --- Front Logic ---
	const words = currentCard.English.split("/");
	// Example: "affect/effect" -> "Affect · Effect"
	// Capitalize words for diagram match
	const capitalizedWords = words.map(w => w.charAt(0).toUpperCase() + w.slice(1));
	document.getElementById("card-front-vs").textContent = capitalizedWords.join("  ·  ");

	const sentence = currentCard["Sample Sentence"];
	let maskedSentence = sentence;

	// Sort words by length descending so we don't partial-match inside other words
	const sortedWords = [...words].sort((a, b) => b.length - a.length);
	sortedWords.forEach(word => {
		const escapedWord = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); 
		// Use a simpler blank line
		const regex = new RegExp(`\\b${escapedWord}\\b`, 'gi');
		maskedSentence = maskedSentence.replace(regex, "_______");
	});
	
	document.getElementById("card-front-sentence").textContent = maskedSentence;

	// Tags: ▴ Verb  ▴ Noun
	const tagsContainer = document.getElementById("card-front-tags");
	tagsContainer.innerHTML = ""; // Clear
	
	// Assuming POS is "Verb/Noun"
	const posList = currentCard.POS.split("/");
	posList.forEach((pos, idx) => {
		const span = document.createElement("span");
		span.classList.add("md3-tag");
		
		const colorVar = getSemanticColorClass(pos);
		span.style.color = colorVar; // e.g. "var(--semantic-action)"
		
		// Use innerHTML to set the triangle + text
		span.innerHTML = `▴ ${pos}`;
		tagsContainer.appendChild(span);
	});


	// --- Back Logic ---
	setTimeout(() => {
		// Just pick the first word as "Answer" for now, or the one that fits if we knew.
		// For "confusing words", usually one fits the sentence. 
		// Since we don't store "correctIndex", we just default to the first one or main one.
		// The diagram showed "Effect".
		// In a real app we might want to know which word the sentence actually uses.
		// We can infer it by checking which word was replaced in the masked sentence logic, 
		// but since we replaced ALL occurrences, both are masked if both appear.
		// Let's check which word exists in the original sentence.
		const correctWord = words.find(w => sentence.toLowerCase().includes(w.toLowerCase()));
		const displayAnswer = correctWord ? (correctWord.charAt(0).toUpperCase() + correctWord.slice(1)) : capitalizedWords[0];
		
		const answerEl = document.getElementById("card-back-answer-word");
		answerEl.textContent = displayAnswer;
		// Determine color of the answer word based on its specific POS if we can map it.
		// Since POS is "Verb/Noun" list, we can guess.
		// If index found, use that index's POS.
		let answerPos = posList[0]; // Default
		if (correctWord) {
			const idx = words.indexOf(correctWord);
			if (idx !== -1 && posList[idx]) answerPos = posList[idx];
		}
		answerEl.style.color = getSemanticColorClass(answerPos);

		document.getElementById("card-back-chinese").textContent = currentCard.Chinese;
		
		// Cantonese
		const cantoneseText = currentCard.Cantonese || "";
		document.getElementById("card-back-cantonese").textContent = cantoneseText;

		// POS row: "Noun · Result" (Result is not in POS column, but maybe we can approximate or just leave POS)
		const cleanPos = answerPos.charAt(0).toUpperCase() + answerPos.slice(1);
		const posEl = document.getElementById("card-back-pos-full");
		posEl.textContent = `${cleanPos}`;
		posEl.style.color = getSemanticColorClass(answerPos);

		// Explanation / Meaning
		const partsOfSentence = sentence.split("/");
		let explanationHTML = "";
		if (partsOfSentence.length > 1 && words.length > 1) {
			words.forEach((w, i) => {
				const p = posList[i] || "";
				const color = getSemanticColorClass(p);
				// Style: Affect = action (to influence)
				// We don't have exact definitions in CSV like "action (to influence)".
				// We will use the sample sentence part or just the word.
				// Based on diagram: "Affect = action..."
				// We'll mimic this structure: Word = [sentence part or just word itself]
				// Since we lack data, we'll format the user provided sentence parts nicely.
				const sentencePart = partsOfSentence[i] ? partsOfSentence[i].trim() : "";
				const capsW = w.charAt(0).toUpperCase() + w.slice(1);
				explanationHTML += `<div class="md3-definition-row" style="color: ${color}">`;
				explanationHTML += `<span class="md3-word-label">${capsW}</span> = ${sentencePart}`;
				explanationHTML += `</div>`;
			});
		} else {
			explanationHTML = sentence; 
		}
		document.getElementById("card-back-explanation").innerHTML = explanationHTML;
		
		// Memory Tip with Diamond
		let tip = "";
		// Reusing the static logic for demonstration
		if (currentCard.English.toLowerCase().includes("affect")) {
			tip = '"The effect is the end result"';
		}
		document.getElementById("card-back-tip").textContent = tip; 

	}, transitionHalfDuration);

	updateEntries();
}

// Toggle the entries list when the hamburger button in the heading is clicked
document.getElementById("toggle-entries").addEventListener("click", () => {
	document.getElementById("entries").hidden = !document.getElementById("entries").hidden;
});

// Flip the card when the card itself is clicked
document.getElementById("card-inner").addEventListener("click", event => {
	// Only flip the card when clicking on the underlying card faces, not any elements inside.
	// This line is unnecessary for other buttons.
	if (!event.target?.classList?.contains("card-face")) return;

	event.currentTarget.dataset.side = event.currentTarget.dataset.side === "front" ? "back" : "front";
});

/** Navigates to the previous card. */
function previousCard() {
	currentIndex = (currentIndex - 1 + cards.length) % cards.length;
}

/** Navigates to the next card. */
function nextCard() {
	currentIndex = (currentIndex + 1) % cards.length;
}

document.getElementById("btn-back").addEventListener("click", () => {
	previousCard();
	renderCard();
});
document.getElementById("btn-skip").addEventListener("click", () => {
	nextCard();
	renderCard();
});

/**
 * Mapping between the user's selection (Again, Good, Easy) and the number of days until the due date.
 */
const dayOffset = { again: 1, good: 3, easy: 7 };

/**
 * Records learning progress by updating the card's due date based on the user's selection (Again, Good, Easy).
 */
function updateDueDate(type) {
	const card = cards[currentIndex];
	const today = new Date();
	const dueDate = new Date(today.setDate(today.getDate() + dayOffset[type]) - today.getTimezoneOffset() * 60 * 1000);
	(progressData[card.ID] ??= {}).dueDate = dueDate.toISOString().split("T")[0]; // Print the date in YYYY-MM-DD format
	saveProgress(progressData);
	updateEntries();
}

document.getElementById("btn-again").addEventListener("click", () => {
	updateDueDate("again");
	nextCard();
	renderCard();
});
document.getElementById("btn-good").addEventListener("click", () => {
	updateDueDate("good");
	nextCard();
	renderCard();
});
document.getElementById("btn-easy").addEventListener("click", () => {
	updateDueDate("easy");
	nextCard();
	renderCard();
});

// Initial render
initEntries();
renderCard();
