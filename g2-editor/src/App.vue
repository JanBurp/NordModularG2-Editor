<template>
	<svg style="position: absolute; width: 0; height: 0; overflow: hidden" aria-hidden="true">
		<SvgGradientDefs />
	</svg>
	<div class="flex flex-col h-screen">
		<!-- items-start: device groups wrap onto more lines, the items left of them stay on the first -->
		<ToolBar class="items-start!">
			<template v-if="device">
				<div class="flex items-center gap-2 shrink-0">
					<!-- this bar wraps inside its device groups, so it never gets data-tight: its labels hide by width -->
					<ToolBarLabel class="w-10 @max-[1489px]/toolbar:hidden">Perf:</ToolBarLabel>
					<ToolBarText class="w-36 cursor-pointer" hint="renamePerf" @click="openPerfNameDialog">{{ device.perfName }}</ToolBarText>
					<ToolBarLabel class="@max-[1489px]/toolbar:hidden">Clk:</ToolBarLabel>
					<ToolBarText class="w-13 cursor-pointer hover:text-input" hint="setBpm" @click="openBpmDialog">{{ device.bpm }}</ToolBarText>
					<Button variant="toggle" :active="device.clockRunning" hint="clockRun" @click="device.setClockRunning(!device.clockRunning)">Run</Button>
				</div>
				<ToolBarDivider />
				<!-- Wrapped lines start below the first device group -->
				<div class="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0 flex-1">
					<DeviceGroup
						v-for="d in deviceGroups"
						:key="d.viewId"
						:active="d.viewId === ownGroup.viewId"
						:name="d.name"
						:status="isOfflineMode ? null : d.status"
						:perf-mode="d.perfMode"
						:selected-slot="d.selectedSlot"
						:slots-active="d.slotsActive"
						:slots-keyed="d.slotsKeyed"
						@select="onDeviceGroup(d)"
						@slot="(slot, mod) => onDeviceGroup(d, { kind: 'slot', slot, mod })"
						@perf="(shift) => onDeviceGroup(d, { kind: 'perf', shift })"
						@contextmenu="(e) => openDeviceGroupMenu(e, d)"
					/>
				</div>
			</template>

			<button
				class="status-badge ml-auto"
				:class="device.statusClass"
				data-testid="connection-status"
				@click="onStatusBadgeClick"
				@mouseenter="showHint('connectionToggle')"
				@mouseleave="clearHint"
			>
				<ConnectionDot :status="device.status" />
				<span>{{ device.statusLabel }}</span>
			</button>
		</ToolBar>

		<ExtendedToolBar v-if="settingsStore.toolbarMode !== 'hidden' && !uiStore.showBankOrganizer" :layout="settingsStore.toolbarMode" />
		<PatchToolBar
			v-if="currentPatch && !uiStore.showBankOrganizer"
			:patch-name="patchName"
			@variation-click="handleVariationClick"
			@patch-name-click="() => openPatchNameDialog(patchName)"
		/>
		<ParameterPages v-if="currentPatch && !uiStore.showBankOrganizer && settingsStore.paramPagesBarShown" />
		<SearchReplaceBar v-if="currentPatch && !uiStore.showBankOrganizer && settingsStore.showSearchReplace" />
		<ParamDragGhost />
		<ToolbarValueHint />
		<KnobDragCursor />

		<div class="flex-1 flex overflow-hidden">
			<div
				ref="canvasAreaRef"
				class="flex-1 min-w-0 bg-surface-2 flex flex-col overflow-hidden transition-[filter]"
				:class="{ 'brightness-60': uiStore.mutatorFocused }"
			>
				<BankOrganizer v-if="uiStore.showBankOrganizer" />
				<!-- display:contents keeps the canvas layout; v-show (not v-if) keeps its zoom/scroll while the organizer is open -->
				<div v-if="currentPatch" v-show="!uiStore.showBankOrganizer" class="contents">
					<div v-show="showVoice" class="relative overflow-hidden min-h-0" :class="{ 'flex-1': !isSplit }" :style="voiceWrapperStyle">
						<PatchCanvas
							:key="patchName + '-voice'"
							:modules="voiceModules"
							:cables="voiceCables"
							:variation="uiStore.variation"
							area="va"
							:selected-cables="uiStore.selectedCables"
							:selected-module-indices="voiceSelectedModules"
							@jack-drag-start="(info) => onJackDragStart(info, 1)"
							@jack-drag-end="(info) => jackPatching.handleJackDragEnd({ ...info, area: 1 })"
							@module-move="voiceOps.handleModuleMove"
							@module-drop="voiceOps.handleModuleDrop"
							@mode-change="voiceOps.handleModeChange"
							@param-change="voiceOps.handleParamChange"
							@module-label-edit="(info) => handleModuleLabelEdit({ ...info, area: 'voice' })"
							@module-delete="voiceOps.handleModuleDelete"
							@module-paste-params="voiceOps.handlePasteParams"
							@module-color-change="voiceOps.handleModuleColorChange"
							@module-replace="voiceOps.handleModuleReplace"
							@jack-delete-connected="voiceOps.handleJackDeleteConnected"
							@jack-break-connection="voiceOps.handleJackBreakConnection"
							@jack-set-cable-color="voiceOps.handleJackSetCableColor"
							@cable-group-drop="(info) => voiceOps.handleCableGroupDrop(info.group, info.fromJack, info.toJack)"
							@param-label-edit="(info) => handleParamLabelEdit({ ...info, area: 'voice' })"
						/>
					</div>

					<AreaSplitBar @drag-start="startDividerDrag" />

					<div v-show="showFx" class="relative overflow-hidden min-h-0 flex-1">
						<PatchCanvas
							:key="patchName + '-fx'"
							:modules="fxModules"
							:cables="fxCables"
							:variation="uiStore.variation"
							area="fx"
							:selected-cables="uiStore.selectedCables"
							:selected-module-indices="fxSelectedModules"
							@jack-drag-start="(info) => onJackDragStart(info, 0)"
							@jack-drag-end="(info) => jackPatching.handleJackDragEnd({ ...info, area: 0 })"
							@module-move="fxOps.handleModuleMove"
							@module-drop="fxOps.handleModuleDrop"
							@mode-change="fxOps.handleModeChange"
							@param-change="fxOps.handleParamChange"
							@module-label-edit="(info) => handleModuleLabelEdit({ ...info, area: 'fx' })"
							@module-delete="fxOps.handleModuleDelete"
							@module-paste-params="fxOps.handlePasteParams"
							@module-color-change="fxOps.handleModuleColorChange"
							@module-replace="fxOps.handleModuleReplace"
							@jack-delete-connected="fxOps.handleJackDeleteConnected"
							@jack-break-connection="fxOps.handleJackBreakConnection"
							@jack-set-cable-color="fxOps.handleJackSetCableColor"
							@cable-group-drop="(info) => fxOps.handleCableGroupDrop(info.group, info.fromJack, info.toJack)"
							@param-label-edit="(info) => handleParamLabelEdit({ ...info, area: 'fx' })"
						/>
					</div>
				</div>

				<MeterGraph v-if="settingsStore.showMeterGraph && !uiStore.showBankOrganizer" class="mt-auto" />
				<VirtualKeyboard v-if="settingsStore.showVirtualKeyboard" class="mt-auto bg-surface-1 border-t border-line-subtle" />
			</div>

			<SidePanel v-if="settingsStore.showRightPane && !uiStore.showBankOrganizer" />
		</div>

		<StatusBar v-if="settingsStore.showStatusBar" />

		<SvgViewer v-if="uiStore.showSvgViewer" />
	</div>

	<Dialog v-model="showParamLabelDialog" title="Rename Label" confirm-label="Rename" @confirm="confirmParamLabel" @cancel="showParamLabelDialog = false">
		<input
			v-model="editingParamLabel"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
			maxlength="7"
		/>
	</Dialog>

	<Dialog v-model="showLabelDialog" title="Rename Module" confirm-label="Rename" @confirm="confirmModuleLabel" @cancel="showLabelDialog = false">
		<input
			v-model="editingLabel"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
			maxlength="16"
		/>
	</Dialog>

	<Dialog v-model="showPatchNameDialog" title="Rename Patch" confirm-label="Rename" @confirm="confirmPatchName" @cancel="cancelPatchNameDialog">
		<input
			v-model="editingPatchName"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
			maxlength="16"
		/>
	</Dialog>

	<Dialog v-model="showPerfNameDialog" title="Rename Performance" confirm-label="Rename" @confirm="confirmPerfName" @cancel="cancelPerfNameDialog">
		<input
			v-model="editingPerfName"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
			maxlength="16"
		/>
	</Dialog>

	<Dialog
		v-model="saveToLibraryDialog.showDialog.value"
		:title="libraryEditing ? 'Edit Library Item' : 'Save Selection to Library'"
		confirm-label="Save"
		@confirm="saveToLibraryDialog.confirm"
		@cancel="saveToLibraryDialog.cancel"
	>
		<!-- Group: pick an existing one from the list, or type a new one ('Saved' = the library folder itself) -->
		<div class="flex flex-col gap-2 text-sm">
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Group</span>
				<ComboInput
					v-model="saveToLibraryDialog.editingValue.value.group"
					:options="libraryGroups"
					placeholder="Saved"
					data-testid="save-library-group"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Name</span>
				<input
					v-model="saveToLibraryDialog.editingValue.value.name"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
					data-testid="save-library-name"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Author</span>
				<input
					v-model="saveToLibraryDialog.editingValue.value.author"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
					data-testid="save-library-author"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">License</span>
				<input
					v-model="saveToLibraryDialog.editingValue.value.license"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
					data-testid="save-library-license"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Source</span>
				<input
					v-model="saveToLibraryDialog.editingValue.value.source"
					placeholder="URL or patch name"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
					data-testid="save-library-source"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Tags</span>
				<input
					v-model="saveToLibraryDialog.editingValue.value.tags"
					placeholder="comma separated — the group is added"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
					data-testid="save-library-tags"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="text-xs text-content-secondary">Notes</span>
				<textarea
					v-model="saveToLibraryDialog.editingValue.value.notes"
					rows="4"
					class="w-full px-2 py-1 border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default resize-y"
					data-testid="save-library-notes"
				/>
			</label>
			<div class="text-xs text-content-muted break-words" data-testid="save-library-assignments">
				Assignments: {{ saveToLibraryDialog.editingValue.value.assignments }}
			</div>
		</div>
	</Dialog>
	<Dialog
		v-model="libraryInsertDialog.showDialog.value"
		title="Insert Library Item"
		confirm-label="Insert"
		@confirm="libraryInsertDialog.confirm"
		@cancel="libraryInsertDialog.cancel"
	>
		<!-- Which of the item's assignments to keep; "in use" ones replace the patch's own -->
		<div class="flex flex-col gap-1 text-sm" data-testid="library-assignments">
			<div class="text-xs text-content-secondary mb-1">Keep these assignments:</div>
			<label v-for="(row, i) in libraryInsertDialog.editingValue.value" :key="i" class="flex items-center gap-2 cursor-pointer">
				<CheckBox v-model="row.keep" :data-testid="`library-assignment-${i}`" />
				<span class="text-xs text-content-muted w-12">{{ { knobs: 'Knob', morphs: 'Morph', midi: 'MIDI' }[row.kind] }}</span>
				<span class="flex-1">{{ row.label }}</span>
				<span v-if="row.inUse" class="text-xs text-amber-300">in use</span>
			</label>
		</div>
	</Dialog>

	<Dialog v-model="showMorphLabelDialog" title="Rename Morph Group" confirm-label="Rename" @confirm="confirmMorphLabel" @cancel="cancelMorphLabel">
		<input
			v-model="editingMorphLabel"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
			maxlength="7"
		/>
	</Dialog>

	<Dialog v-model="showBpmDialog" title="Set BPM" confirm-label="Set" @confirm="confirmBpm" @cancel="cancelBpmDialog">
		<input
			v-model.number="editingBpm"
			type="number"
			min="30"
			max="240"
			class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
		/>
	</Dialog>

	<Dialog v-model="downloadToSlot.showDialog.value" title="Download to Slot" :show-confirm="false" @cancel="downloadToSlot.cancel">
		<div class="text-sm text-content-primary mb-2">Download the current patch to a slot in the connected synth.</div>
		<div class="flex flex-col gap-2">
			<div v-for="s in downloadToSlot.slotOptions" :key="s" class="flex items-center gap-2">
				<Button variant="default" :disabled="s === downloadToSlot.currentSlot.value" class="w-20" @click="downloadToSlot.selectSlot(s)">
					Slot {{ s }}
				</Button>
				<span class="text-sm text-content-secondary truncate">{{ downloadToSlot.slotNames.value[s] }}</span>
			</div>
		</div>
	</Dialog>

	<Dialog v-model="storeInSynth.showDialog.value" title="Save in Synth" confirm-label="Save" @confirm="storeInSynth.confirm" @cancel="storeInSynth.cancel">
		<div class="text-sm text-content-primary mb-2">Save the {{ storeInSynth.kind.value }} at a synthesizer memory location.</div>
		<div class="flex gap-2">
			<div class="flex-1">
				<label class="text-content-secondary text-xs">Bank</label>
				<select
					v-model.number="storeInSynth.bank.value"
					class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
				>
					<option v-for="b in storeInSynth.maxBank.value" :key="b" :value="b">{{ b }}</option>
				</select>
			</div>
			<div class="flex-1">
				<label class="text-content-secondary text-xs">Location</label>
				<select
					v-model.number="storeInSynth.location.value"
					class="w-full px-2 py-1 text-sm border border-line-default rounded bg-surface-2 text-content-primary focus:outline-none focus:border-line-default"
				>
					<option v-for="l in storeInSynth.maxLocation.value" :key="l" :value="l">{{ storeInSynth.locationLabel(l) }}</option>
				</select>
			</div>
		</div>
	</Dialog>

	<Dialog
		v-model="bankUpload.showDialog.value"
		title="Bank Upload (from G2)"
		confirm-label="Upload"
		:close-on-confirm="false"
		:disable-confirm="bankUpload.inProgress.value"
		:prevent-close="bankUpload.inProgress.value"
		@confirm="bankUpload.confirm"
		@cancel="bankUpload.cancel"
	>
		<div class="space-y-4">
			<div class="flex items-center gap-2" :class="{ 'opacity-50 pointer-events-none': bankUpload.locked.value }">
				<span class="text-sm text-content-secondary w-20">Type:</span>
				<BtnGroup
					:model-value="bankUpload.type.value"
					:options="BANK_TYPE_OPTIONS"
					stretch
					class="flex-1"
					@update:model-value="bankUpload.type.value = $event as 'patch' | 'performance'"
				/>
			</div>
			<div class="flex items-center gap-2" :class="{ 'opacity-50 pointer-events-none': bankUpload.locked.value }">
				<span class="text-sm text-content-secondary w-20">Bank:</span>
				<select
					v-model="bankUpload.bankNum.value"
					:disabled="bankUpload.inProgress.value"
					class="flex-1 px-2 py-1 text-sm bg-surface-2 rounded border border-line-default text-content-primary"
				>
					<option v-for="n in bankUpload.bankOptions.value" :key="n" :value="n">{{ n }}</option>
				</select>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-sm text-content-secondary w-20">Folder:</span>
				<div class="flex-1 flex items-center gap-1">
					<input
						v-model="bankUpload.folder.value"
						:disabled="bankUpload.inProgress.value"
						class="flex-1 px-2 py-1 text-sm bg-surface-2 rounded border border-line-default text-content-primary"
						readonly
						placeholder="Select folder..."
					/>
					<button
						class="px-2 py-1 text-xs bg-surface-3 rounded hover:bg-surface-4 disabled:opacity-50 disabled:cursor-not-allowed"
						:disabled="bankUpload.inProgress.value"
						@click="bankUpload.selectFolder"
					>
						Browse...
					</button>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-sm text-content-secondary w-20">Name:</span>
				<input
					v-model="bankUpload.filename.value"
					:disabled="bankUpload.inProgress.value"
					class="flex-1 px-2 py-1 text-sm bg-surface-2 rounded border border-line-default text-content-primary"
					placeholder="(optional)"
				/>
			</div>
			<ProgressBar
				v-if="bankUpload.inProgress.value"
				:text="
					bankUpload.progress.value
						? `Uploading… location ${bankUpload.progress.value.location}/${bankUpload.progress.value.total} (${bankUpload.progress.value.written} written, ${bankUpload.progress.value.empty} empty)`
						: 'Uploading bank from G2...'
				"
				:value="bankUpload.progress.value?.location ?? 0"
				:max="bankUpload.progress.value?.total ?? 0"
				:detail="bankUpload.progress.value ? `${bankUpload.progress.value.location}: ${bankUpload.progress.value.name || '(empty)'}` : undefined"
			/>
			<div class="text-xs text-content-secondary">
				Save complete {{ bankUpload.type.value }} bank from synth memory to disk.<br />Creates individual sound files + .pchList file.
			</div>
		</div>
	</Dialog>

	<Dialog
		v-model="bankDownload.showDialog.value"
		title="Bank Download (to G2)"
		confirm-label="Download"
		:close-on-confirm="false"
		:disable-confirm="bankDownload.inProgress.value"
		:prevent-close="bankDownload.inProgress.value"
		@confirm="bankDownload.confirm"
		@cancel="bankDownload.cancel"
	>
		<div class="space-y-4">
			<div v-if="bankDownload.showWarning.value" class="p-3 bg-red-500/20 border border-red-400 rounded text-danger text-sm text-center">
				<div><strong>WARNING:</strong> This will OVERWRITE the entire bank.</div>
			</div>
			<div class="flex items-center gap-2" :class="{ 'opacity-50 pointer-events-none': bankDownload.locked.value }">
				<span class="text-sm text-content-secondary w-20">Type:</span>
				<BtnGroup
					:model-value="bankDownload.type.value"
					:options="BANK_TYPE_OPTIONS"
					stretch
					class="flex-1"
					@update:model-value="bankDownload.type.value = $event as 'patch' | 'performance'"
				/>
			</div>
			<div class="flex items-center gap-2" :class="{ 'opacity-50 pointer-events-none': bankDownload.locked.value }">
				<span class="text-sm text-content-secondary w-20">Bank:</span>
				<select
					v-model="bankDownload.bankNum.value"
					:disabled="bankDownload.inProgress.value"
					class="flex-1 px-2 py-1 text-sm bg-surface-2 rounded border border-line-default text-content-primary"
				>
					<option v-for="n in bankDownload.bankOptions.value" :key="n" :value="n">{{ n }}</option>
				</select>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-sm text-content-secondary w-20">Type:</span>
				<div class="flex-1 flex items-center gap-2">
					<BtnGroup
						:model-value="bankDownload.sourceType.value"
						:options="SOURCE_TYPE_OPTIONS"
						class="whitespace-nowrap"
						@update:model-value="bankDownload.setSourceType($event as 'pchList' | 'folder')"
					/>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-sm text-content-secondary w-20">Source:</span>
				<div class="flex gap-2">
					<input
						v-model="bankDownload.sourcePath.value"
						:disabled="bankDownload.inProgress.value"
						class="flex-1 px-2 py-1 text-sm bg-surface-2 rounded border border-line-default text-content-primary"
						readonly
						:placeholder="bankDownload.sourceType.value === 'pchList' ? 'Select .pchList file...' : 'Select folder...'"
					/>
					<button
						class="px-2 py-1 text-xs bg-surface-3 rounded hover:bg-surface-4 disabled:opacity-50 disabled:cursor-not-allowed"
						:disabled="bankDownload.inProgress.value"
						@click="bankDownload.selectSource"
					>
						Browse...
					</button>
				</div>
			</div>
			<div v-if="bankDownload.inProgress.value" class="space-y-1">
				<div v-if="bankDownload.reloadingNames.value" class="text-orange-400 text-sm">Reloading patch/performance names from G2…</div>
				<ProgressBar
					v-else
					:text="
						bankDownload.progress.value
							? `Downloading… location ${bankDownload.progress.value.location}/${bankDownload.progress.value.total} (${bankDownload.progress.value.written} written, ${bankDownload.progress.value.cleared} cleared${bankDownload.progress.value.failed ? `, ${bankDownload.progress.value.failed} failed` : ''})`
							: 'Downloading bank to G2...'
					"
					:value="bankDownload.progress.value?.location ?? 0"
					:max="bankDownload.progress.value?.total ?? 0"
					:detail="
						bankDownload.progress.value ? `${bankDownload.progress.value.location}: ${bankDownload.progress.value.name || '(empty)'}` : undefined
					"
				/>
			</div>
			<div class="text-xs text-content-secondary">
				Download bank to synth memory.<br />Source can be a .pchList file or a folder patch files (max 128).
			</div>
		</div>
	</Dialog>

	<AboutDialog
		v-model="showAboutDialog"
		:closable="!startingUp"
		:connecting="startingUp"
		:connecting-message="loadingMessage"
		:progress="namesProgress"
		:message="aboutMessage"
		@update-available="onUpdateAvailable"
	/>

	<LoadingOverlay :show="isLoading" :message="loadingMessage" />

	<Dialog v-model="showDisconnected" title="G2 disconnected" :show-cancel="false">
		<div class="text-sm text-content-primary">Lost contact with the G2 — check the USB cable and power.</div>
		<div class="mt-2 text-xs text-content-secondary">The editor keeps your patches and sends them to the G2 again when it reconnects.</div>
	</Dialog>

	<DriverErrorDialog @retry="toggleConnection" />

	<ParamEditDialog />

	<ContextMenu v-if="ctxState.visible" :items="ctxState.items" :x="ctxState.x" :y="ctxState.y" @close="closeCtxMenu" />

	<ModuleModeDropdown
		v-if="modeDropdownState.visible && modeDropdownState.paramDef"
		:param-def="modeDropdownState.paramDef"
		:value="modeDropdownState.value"
		:x="modeDropdownState.x"
		:y="modeDropdownState.y"
		:module-id="modeDropdownState.moduleId"
		:lv="modeDropdownState.lv"
		@select="selectMode"
		@close="closeModeDropdown"
	/>

	<DrumSynthPresetDropdown
		v-if="dsPresetDropdownState.visible"
		:x="dsPresetDropdownState.x"
		:y="dsPresetDropdownState.y"
		:selected-index="dsPresetDropdownState.selectedIndex"
		@select="selectDsPreset"
		@close="closeDsPresetDropdown"
	/>

	<QuickAddModule v-if="uiStore.showQuickAdd" :x="quickAddPos.x" :y="quickAddPos.y" @close="uiStore.showQuickAdd = false" />

	<KeyCommandsPage v-if="uiStore.showKeyCommandsPage" @close="uiStore.showKeyCommandsPage = false" />

	<Toast />
</template>

<script setup lang="ts">
	import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
	import PatchCanvas from './components/canvas/PatchCanvas.vue';
	import BankOrganizer from './components/banks/BankOrganizer.vue';
	import ProgressBar from './components/common/ProgressBar.vue';
	import SidePanel from './components/panels/SidePanel.vue';
	import Button from './components/toolbar/Button.vue';
	import BtnGroup from './components/toolbar/BtnGroup.vue';
	import ToolBar from './components/toolbar/ToolBar.vue';
	import ToolBarLabel from './components/toolbar/ToolBarLabel.vue';
	import ToolBarText from './components/toolbar/ToolBarText.vue';
	import ToolBarDivider from './components/toolbar/ToolBarDivider.vue';
	import ExtendedToolBar from './components/toolbar/ExtendedToolBar.vue';
	import PatchToolBar from './components/toolbar/PatchToolBar.vue';
	import ParameterPages from './components/toolbar/ParameterPages.vue';
	import SearchReplaceBar from './components/toolbar/SearchReplaceBar.vue';
	import ParamDragGhost from './components/common/ParamDragGhost.vue';
	import ToolbarValueHint from './components/common/ToolbarValueHint.vue';
	import KnobDragCursor from './components/common/KnobDragCursor.vue';
	import StatusBar from './components/toolbar/StatusBar.vue';
	import AreaSplitBar from './components/canvas/AreaSplitBar.vue';
	import VirtualKeyboard from './components/toolbar/VirtualKeyboard.vue';
	import MeterGraph from './components/canvas/MeterGraph.vue';
	import Dialog from './components/common/Dialog.vue';
	import ComboInput from './components/common/ComboInput.vue';
	import LoadingOverlay from './components/common/LoadingOverlay.vue';
	import ContextMenu from './components/common/ContextMenu.vue';
	import { useContextMenu } from './composables/useContextMenu';
	import ModuleModeDropdown from './components/canvas/ModuleModeDropdown.vue';
	import { useModeDropdown } from './composables/useModeDropdown';
	import DrumSynthPresetDropdown from './components/canvas/DrumSynthPresetDropdown.vue';
	import { useDrumSynthPresetDropdown } from './composables/useDrumSynthPresetDropdown';
	import SvgGradientDefs from './components/canvas/SvgGradientDefs.vue';
	import SvgViewer from './components/canvas/SvgViewer.vue';

	import { useAreaMode } from './composables/useAreaMode';
	import { useG2, namesLoadProgress, deviceSummary } from './composables/useG2';
	import { useJackPatching } from './composables/useJackPatching';
	import { useGhostCable, isGhostJack } from './composables/useGhostCable';
	import { commitClickModeSnap } from './composables/useJackDragInteraction';
	import type { JackDragInfo } from './types';
	import { useModuleLabelDialog } from './composables/useModuleLabelDialog';
	import { useMorphLabelDialog } from './composables/useMorphLabelDialog';
	import { usePatchOperations } from './composables/usePatchOperations';
	import { usePatchNameDialog } from './composables/usePatchNameDialog';
	import { useLibrary } from './composables/useLibrary';
	import CheckBox from './components/common/CheckBox.vue';
	import { usePerfNameDialog } from './composables/usePerfNameDialog';
	import { useBpmDialog } from './composables/useBpmDialog';
	import { useBankDownloadDialog } from './composables/useBankDownloadDialog';
	import { useBankUploadDialog } from './composables/useBankUploadDialog';
	import { useDownloadToSlotDialog } from './composables/useDownloadToSlotDialog';
	import { useStoreInSynthDialog } from './composables/useStoreInSynthDialog';
	import { useSlotManagement } from './composables/useSlotManagement';
	import { useCcMirror } from './midi/ccMirror';
	import { useMidiControl } from './midi/controlEngine';
	import { usePatchAdjusterCommit } from './composables/usePatchAdjusterCommit';
	import { useUndoTarget } from './composables/useUndoTarget';
	import { useElectronMenuActions } from './composables/useElectronMenuActions';
	import { useRemoteModuleDrop } from './composables/useRemoteModuleDrop';
	import { useModuleKeyboard } from './composables/useModuleKeyboard';
	import { useWindowTitle } from './composables/useWindowTitle';
	import { APP_NAME } from '@/constants';
	import ParamEditDialog from './components/common/ParamEditDialog.vue';
	import AboutDialog from './components/common/AboutDialog.vue';
	import DriverErrorDialog from './components/common/DriverErrorDialog.vue';
	import QuickAddModule from './components/common/QuickAddModule.vue';
	import KeyCommandsPage from './components/common/KeyCommandsPage.vue';
	import Toast from './components/common/Toast.vue';
	import { DeviceStatus, useDeviceStore } from './store/device';
	import { useOrganizerHistoryStore } from './store/organizerHistory';
	import { useCableVisibility } from './composables/useCableVisibility';
	import { useSlotsStore } from './store/slots';
	import { useUiStore } from './store/ui';
	import { useMutatorStore } from './store/mutator';
	import type { SlotLabel } from './store/slots';
	import { useBrowserStore } from './store/browser';
	import { useSettingsStore } from './store/settings';
	import { useConnectedDevicesStore, type ConnectedDeviceInfo } from './store/connectedDevices';
	import DeviceGroup from './components/toolbar/DeviceGroup.vue';
	import type { DeviceAction } from './types';
	import ConnectionDot from './components/common/ConnectionDot.vue';
	import { useStatusHint, holdHints, releaseHints } from './composables/useStatusHint';
	import { isMac } from './utils/platform';
	import { STATUS_HINTS } from './constants/statusHints';

	import { SLOT_LABELS, BANK_TYPE_OPTIONS, SOURCE_TYPE_OPTIONS } from './constants';

	const { state: ctxState, close: closeCtxMenu, open: openCtxMenu } = useContextMenu();
	const { state: modeDropdownState, close: closeModeDropdown, select: selectMode } = useModeDropdown();
	const { state: dsPresetDropdownState, close: closeDsPresetDropdown, select: selectDsPreset } = useDrumSynthPresetDropdown();
	const { toggleShowHideAll: toggleAllCables } = useCableVisibility();
	const { showHint, clearHint } = useStatusHint();

	const device = useDeviceStore();
	const slotsStore = useSlotsStore();

	// Like the official editor's "lost contact" alert; closes by itself once the G2 is back.
	const showDisconnected = ref(false);
	watch(
		() => device.status,
		(status) => (showDisconnected.value = status === DeviceStatus.Lost),
	);
	// The Bank Organizer's undo steps describe this G2's banks: forget them once it is gone.
	const organizerHistory = useOrganizerHistoryStore();
	watch(
		() => device.status,
		(status) => {
			if (status === DeviceStatus.Lost || status === DeviceStatus.Disconnected) organizerHistory.clear();
		},
	);
	// Swallow every key while the performance is re-sent after a reconnect. Capture phase on window, registered before
	// any component's own listener, so no shortcut can edit a patch underneath the overlay.
	function blockKeysWhileResyncing(e: KeyboardEvent) {
		if (!device.resyncing) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	}
	window.addEventListener('keydown', blockKeysWhileResyncing, true);
	const uiStore = useUiStore();
	const browserStore = useBrowserStore();
	const settingsStore = useSettingsStore();
	const connectedDevices = useConnectedDevicesStore();
	const isOfflineMode = computed(() => window.electronAPI?.isOffline ?? false);
	const jackPatching = useJackPatching();
	const { clearGhostCable, cycleGhostCable, confirmGhostCable } = useGhostCable();

	watch(
		() => uiStore.ghostCable,
		(ghost) => {
			if (ghost && isGhostJack(ghost.to)) showHint('ghostCable');
			else if (uiStore.statusHint === STATUS_HINTS.ghostCable) clearHint();
		},
	);

	function onJackDragStart(info: JackDragInfo, area: 0 | 1) {
		if (settingsStore.cableConnectMode === 'click') jackPatching.armOrConnect({ ...info, area });
		else jackPatching.handleJackDragStart({ ...info, area });
	}

	const canvasAreaRef = ref<HTMLElement | null>(null);
	const { isSplit, showVoice, showFx, voiceWrapperStyle, startDividerDrag } = useAreaMode(canvasAreaRef);

	const isLoading = computed(
		() =>
			(!startingUp.value || !showAboutDialog.value) &&
			(device.resyncing ||
				device.status === DeviceStatus.Connecting ||
				device.status === DeviceStatus.Loading ||
				device.modeChanging ||
				slotsStore.uploadingFromFile ||
				Object.values(slotsStore.slots).some((s) => s.loading)),
	);
	const aboutMessage = computed(() => {
		if (startingUp.value || device.status === DeviceStatus.Connected || device.status === DeviceStatus.Offline) return '';
		return device.status === DeviceStatus.DriverError ? 'USB driver error: the G2 could not be opened.' : 'G2 not connected.';
	});
	const loadingMessage = computed(() => {
		if (device.resyncing) return 'Reloading patches to G2...';
		if (namesLoadProgress.value) return `Loading banks ${namesLoadProgress.value.location}/${namesLoadProgress.value.total}...`;
		if (device.status === DeviceStatus.Connecting) return 'Connecting...';
		if (device.status === DeviceStatus.Loading) return 'Loading patches...';
		if (device.modeChanging) return 'Loading performance...';
		if (slotsStore.uploadingFromFile) return 'Loading file...';
		if (browserStore.synthLoading) return 'Loading synth state...';
		return 'Loading patch...';
	});

	const namesProgress = computed(() => (namesLoadProgress.value ? namesLoadProgress.value.location / namesLoadProgress.value.total : undefined));

	const currentPatch = computed(() => slotsStore.getPatchForSlot(uiStore.slotInFocus));
	const voiceModules = computed(() => slotsStore.getAreaModules(uiStore.slotInFocus, 1));
	const voiceCables = computed(() => slotsStore.getAreaCables(uiStore.slotInFocus, 1));
	const fxModules = computed(() => slotsStore.getAreaModules(uiStore.slotInFocus, 0));
	const fxCables = computed(() => slotsStore.getAreaCables(uiStore.slotInFocus, 0));
	const voiceSelectedModules = computed(() => (uiStore.selectedModulesArea === 'va' ? uiStore.selectedModules : []));
	const fxSelectedModules = computed(() => (uiStore.selectedModulesArea === 'fx' ? uiStore.selectedModules : []));
	const currentModules = computed(() => (uiStore.activeArea === 1 ? voiceModules.value : fxModules.value));
	const patchName = computed(() => slotsStore.getPatchName(uiStore.slotInFocus));

	const {
		showLabelDialog,
		editingLabel,
		showParamLabelDialog,
		editingParamLabel,
		handleModuleLabelEdit,
		confirmModuleLabel,
		handleParamLabelEdit,
		confirmParamLabel,
	} = useModuleLabelDialog();

	const voiceOps = usePatchOperations(() => 'voice');
	const fxOps = usePatchOperations(() => 'fx');

	const {
		showDialog: showPatchNameDialog,
		editingName: editingPatchName,
		open: openPatchNameDialog,
		confirm: confirmPatchName,
		cancel: cancelPatchNameDialog,
	} = usePatchNameDialog();

	const {
		showDialog: showPerfNameDialog,
		editingName: editingPerfName,
		open: openPerfNameDialog,
		confirm: confirmPerfName,
		cancel: cancelPerfNameDialog,
	} = usePerfNameDialog();

	const { showMorphLabelDialog, editingMorphLabel, confirmMorphLabel, cancelMorphLabel } = useMorphLabelDialog();
	const { saveDialog: saveToLibraryDialog, groups: libraryGroups, editing: libraryEditing, insertDialog: libraryInsertDialog } = useLibrary();

	const { showDialog: showBpmDialog, editingBpm, open: openBpmDialog, confirm: confirmBpm, cancel: cancelBpmDialog } = useBpmDialog();

	const bankUpload = useBankUploadDialog();
	const bankDownload = useBankDownloadDialog();
	const downloadToSlot = useDownloadToSlotDialog();
	const storeInSynth = useStoreInSynthDialog();

	const { connectDevice, toggleConnection, hardwareVariationChange, hardwareSlotChange } = useG2();
	// On a driver error: back to the driver dialog (it may have been closed), which has Retry where that helps.
	function onStatusBadgeClick(): void {
		if (device.status === DeviceStatus.DriverError) device.driverDialogDismissed = false;
		else void toggleConnection();
	}

	const { handleSlotClick, handleSlotShiftClick, handleSlotCtrlClick, handleVariationClick, applySlotResult } = useSlotManagement(
		hardwareSlotChange,
		hardwareVariationChange,
	);
	useCcMirror();

	// Mirrors handleSlotClick's own "can't focus an inactive slot while several are
	// active" guard (useSlotManagement.ts) so cycling only ever lands on a selectable slot.
	function cycleSlot(direction: 1 | -1): void {
		const slots = device.device?.slots;
		const activeCount = slots ? slots.filter((s) => s.active).length : 0;
		const selectable =
			slots && activeCount > 1
				? SLOT_LABELS.map((_, i) => i).filter((i) => slots.find((s) => s.slot === SLOT_LABELS[i])?.active)
				: SLOT_LABELS.map((_, i) => i);
		if (selectable.length === 0) return;
		const pos = selectable.indexOf(SLOT_LABELS.indexOf(uiStore.slotInFocus));
		const nextPos = pos === -1 ? 0 : (pos + direction + selectable.length) % selectable.length;
		handleSlotClick(selectable[nextPos]);
	}

	// Minimum time the startup splash stays up, so a fast connect doesn't flash it.
	const SPLASH_MIN_MS = 1000;
	const showAboutDialog = ref(false);
	const updateAvailable = ref(false);
	const startingUp = ref(true);

	function onUpdateAvailable() {
		updateAvailable.value = true;
		showAboutDialog.value = true; // check may finish after the splash already auto-closed
	}
	const quickAddPos = ref({ x: 0, y: 0 });

	function onMouseMove(e: MouseEvent) {
		quickAddPos.value = { x: e.clientX, y: e.clientY };
	}

	const CLIPBOARD_KEYS: Record<string, string> = { c: 'copy', x: 'cut', v: 'paste' };

	function onGlobalKeydown(e: KeyboardEvent) {
		if (uiStore.showKeyCommandsPage) {
			if (e.key === 'Escape') uiStore.showKeyCommandsPage = false;
			return;
		}
		if (uiStore.showQuickAdd) return;

		const el = document.activeElement;
		const isInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
		const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;

		if (isInput) return;

		if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab') {
			e.preventDefault();
			cycleSlot(e.shiftKey ? -1 : 1);
			return;
		}

		// Windows/Linux: Chromium can take Ctrl+C/X/V as its own copy/cut/paste, so the menu accelerators never fire
		const clipboardAction = !isMac && e.ctrlKey && !e.altKey && !e.shiftKey ? CLIPBOARD_KEYS[e.key.toLowerCase()] : undefined;
		if (clipboardAction) {
			e.preventDefault();
			void runMenuAction(clipboardAction);
			return;
		}

		// The menu's Zoom accelerators (CommandOrControl+= / -) don't match the numpad keys
		if ((e.ctrlKey || e.metaKey) && (e.code === 'NumpadAdd' || e.code === 'NumpadSubtract')) {
			e.preventDefault();
			if (e.code === 'NumpadAdd') settingsStore.zoomIn();
			else settingsStore.zoomOut();
			return;
		}

		if (e.key === 'Escape') {
			jackPatching.clearArmed();
			clearGhostCable();
		}

		if (e.key === 'Enter') {
			if (uiStore.armedJack) {
				e.preventDefault();
				commitClickModeSnap();
			} else if (uiStore.ghostCable) {
				e.preventDefault();
				confirmGhostCable();
			}
		}

		// Plain-key shortcuts must not hijack keys meant for a focused control or an open dialog
		const ownsKeys = el instanceof HTMLElement && el.closest('button, [role=slider], [role=menuitem], [role=option], [role=dialog]');
		if (noMod && !ownsKeys && !document.querySelector('[role=dialog]')) {
			switch (e.key) {
				case 'm':
					e.preventDefault();
					uiStore.showQuickAdd = true;
					return;
				case 'r':
					e.preventDefault();
					device.setClockRunning(!device.clockRunning);
					return;
				case 's':
					e.preventDefault();
					uiStore.shakeCables();
					return;
				case 'h':
					e.preventDefault();
					toggleAllCables();
					return;
				case 'u':
				case 'n':
					if (!settingsStore.miniMutatorShown) return; // no Mini Mutator in the toolbars (user's choice)
					e.preventDefault();
					void useMutatorStore().mutateCurrent(e.key === 'u' ? 'mutate' : 'randomize');
					return;
				case ' ':
					e.preventDefault();
					if (e.shiftKey) uiStore.shakeCables();
					else if (uiStore.ghostCable && isGhostJack(uiStore.ghostCable.to)) cycleGhostCable();
					else toggleAllCables();
					return;
			}
		}
	}

	// macOS: ⌘-click (morph assign) and ⌘⌃-click (Ctrl-click = OS right-click) must not pop a context menu.
	function suppressCmdClickMenu(e: MouseEvent) {
		if (isMac && e.metaKey) {
			e.preventDefault();
			e.stopPropagation();
		}
	}

	onMounted(() => {
		window.addEventListener('keydown', onGlobalKeydown);
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mousedown', holdHints, true);
		window.addEventListener('mouseup', releaseHints, true);
		window.addEventListener('dragend', releaseHints, true); // native drags fire dragend, not mouseup
		window.addEventListener('contextmenu', suppressCmdClickMenu, true);
	});
	onUnmounted(() => {
		window.removeEventListener('keydown', onGlobalKeydown);
		window.removeEventListener('keydown', blockKeysWhileResyncing, true);
		window.removeEventListener('mousemove', onMouseMove);
		window.removeEventListener('mousedown', holdHints, true);
		window.removeEventListener('mouseup', releaseHints, true);
		window.removeEventListener('dragend', releaseHints, true);
		window.removeEventListener('contextmenu', suppressCmdClickMenu, true);
		if (!isOfflineMode.value) {
			window.electronAPI?.devices?.offChanged();
			window.electronAPI?.devices?.offAction();
			window.electronAPI?.devices?.offAssigned();
		}
	});

	useRemoteModuleDrop();
	const { runMenuAction } = useElectronMenuActions({
		currentModules,
		currentPatch,
		handleSlotClick,
		handleVariationClick,
		showAbout: () => {
			showAboutDialog.value = true;
		},
	});
	const moduleKeyboard = useModuleKeyboard();
	const undoTarget = useUndoTarget();
	usePatchAdjusterCommit();
	useMidiControl({
		selectSlot: (i) => void handleSlotClick(i),
		cycleSlot,
		selectVariation: (i) => void handleVariationClick(i),
		navigateModule: moduleKeyboard.navigateModule,
		navigateParam: moduleKeyboard.navigateParam,
		undo: () => void undoTarget.undo(),
		redo: () => void undoTarget.redo(),
	});
	useWindowTitle();

	async function handlePerfModeToggle(shift: boolean): Promise<void> {
		try {
			await device.togglePerfMode(shift);
		} catch (e: any) {
			console.error('togglePerfMode failed:', e?.message ?? e);
		}
	}

	// This device's group, straight from the local stores.
	const ownGroup = computed(
		(): ConnectedDeviceInfo => ({
			viewId: connectedDevices.selfId ?? -1,
			detached: connectedDevices.list.find((d) => d.viewId === connectedDevices.selfId)?.detached ?? false,
			active: connectedDevices.selfActive,
			...deviceSummary(),
		}),
	);
	// Every device in main's order, which is the same in every window; just this one until that list includes it.
	const deviceGroups = computed(() => {
		const list = connectedDevices.list;
		if (!list.some((d) => d.viewId === connectedDevices.selfId)) return [ownGroup.value];
		return list.map((d) => (d.viewId === connectedDevices.selfId ? ownGroup.value : d));
	});

	async function runDeviceAction(action: DeviceAction): Promise<void> {
		if (action.kind === 'perf') return handlePerfModeToggle(action.shift);
		if (action.mod === 'shift') handleSlotShiftClick(action.slot);
		else if (action.mod === 'ctrl') handleSlotCtrlClick(action.slot);
		else await handleSlotClick(action.slot);
	}

	// Another device's group switches to that device, then runs the clicked button there.
	function onDeviceGroup(d: ConnectedDeviceInfo, action?: DeviceAction): void {
		if (d.viewId === ownGroup.value.viewId) {
			if (action) void runDeviceAction(action);
		} else window.electronAPI.devices.select(d.viewId, action).catch((err: unknown) => console.error('device select failed:', err));
	}

	function openDeviceGroupMenu(e: MouseEvent, d: ConnectedDeviceInfo): void {
		if (isOfflineMode.value || d.viewId < 0) return;
		const inMainWindow = connectedDevices.list.filter((x) => !x.detached).length;
		const api = window.electronAPI.devices;
		openCtxMenu(e, [
			d.detached
				? { label: 'Move to Main Window', action: () => void api.attach(d.viewId) }
				: { label: 'Open in Separate Window', disabled: inMainWindow < 2, action: () => void api.detach(d.viewId) },
			{ type: 'separator' },
			{ label: 'Close Device', disabled: connectedDevices.list.length < 2, action: () => void api.close(d.viewId) },
		]);
	}

	async function afterConnectRestoreFocus(): Promise<void> {
		if (device.status !== DeviceStatus.Connected) return;
		// The G2's focused slot, not the first keyed one: several slots can be keyed at once.
		const focusLabel = (device.device?.performance?.focus || 'A') as SlotLabel;
		const idx = SLOT_LABELS.indexOf(focusLabel);
		if (idx >= 0) {
			const slot = SLOT_LABELS[idx];
			uiStore.setSlotInFocus(slot);
			const slotEntry = slotsStore.slots[slot];
			if (slotEntry.patch) {
				applySlotResult({ patch: slotEntry.patch, name: slotEntry.name });
			} else {
				applySlotResult(await slotsStore.loadSlot(slot));
			}
			// 0x58 always answers with the Patch page, 0x59 with the Global page. Ask for the Patch
			// page while still in Patch view; in Global source the 0x1E reply then flips the view
			// to Global and sets the Global page.
			uiStore.setGlobalPagesActive(false);
			await slotsStore.requestParamPage();
			if (device.device?.performance?.knobSourceGlobal) await slotsStore.requestGlobalParamPage();
		}
	}

	// Binds this view to a specific physical G2 (one view per device, see electron/main.ts)
	// before running the existing single-device connect flow unchanged. Only once: main can
	// assign a device both up front and by event (devices:assigned).
	let bound = false;
	async function bindAndConnect(bus: number, deviceAddr: number): Promise<void> {
		if (bound) return;
		bound = true;
		try {
			await window.electronAPI.devices.connect(bus, deviceAddr);
		} catch (err) {
			// Not bound after all: a later devices:assigned may still bind this view.
			bound = false;
			throw err;
		}
		await connectDevice({ silent: showAboutDialog.value });
	}

	// A G2 switched on while this view had none.
	async function onAssigned({ bus, device: deviceAddr }: { bus: number; device: number }): Promise<void> {
		if (bound) return;
		await bindAndConnect(bus, deviceAddr);
		await afterConnectRestoreFocus();
		if (device.status === DeviceStatus.Connected && !updateAvailable.value) showAboutDialog.value = false;
	}

	onMounted(async () => {
		try {
			await startup();
		} finally {
			startingUp.value = false;
		}
	});

	async function startup(): Promise<void> {
		const { version, platform } = await window.electronAPI.getAppInfo();
		console.log(`[startup] ${APP_NAME} v${version} — ${platform}`);

		if (isOfflineMode.value) {
			device.status = DeviceStatus.Offline;
			showAboutDialog.value = false;
			return;
		}

		const splashStart = Date.now();
		window.electronAPI.devices.onChanged((list) => connectedDevices.applyList(list));
		window.electronAPI.devices.onAction((action) => void runDeviceAction(action));
		window.electronAPI.devices.onAssigned((assignment) => void onAssigned(assignment));
		connectedDevices.setSelfId(await window.electronAPI.devices.self());

		// A device view is pre-assigned a specific device by the main process, which also
		// decides showSplash there (synchronously, in creation order) — not left to whichever
		// view's onMounted happens to run first, which would be a real race between independent
		// renderer processes. A view with no assignment (the single-view fallback when no
		// devices were found at launch) falls back to claimStartupSplash().
		const assignment = await window.electronAPI.devices.getAssignment();
		if (assignment) {
			showAboutDialog.value = assignment.showSplash;
			await bindAndConnect(assignment.bus, assignment.device);
		} else {
			showAboutDialog.value = await window.electronAPI.claimStartupSplash();
			const found = await window.electronAPI.devices.list();
			const unclaimed = found.filter((d) => !d.alreadyConnected);
			if (unclaimed.length > 0) await bindAndConnect(unclaimed[0].bus, unclaimed[0].device);
			else await connectDevice({ silent: showAboutDialog.value });
		}

		await afterConnectRestoreFocus();
		// Keep the splash open on a failed connect so the user sees why (message + Close in AboutDialog). Not on a
		// driver error: DriverErrorDialog says why, and the splash would stay open behind it after the driver install.
		if (device.status === DeviceStatus.DriverError) {
			if (!updateAvailable.value) showAboutDialog.value = false;
		} else if (device.status === DeviceStatus.Connected) {
			const remaining = SPLASH_MIN_MS - (Date.now() - splashStart);
			if (showAboutDialog.value && remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
			if (!updateAvailable.value) showAboutDialog.value = false;
		}
	}
</script>
