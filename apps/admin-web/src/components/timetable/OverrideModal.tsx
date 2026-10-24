import React, { useState } from 'react';
import {
  AlertTriangle,
  RotateCcw,
  UserCheck,
  BookOpen,
  ArrowRightLeft,
  MoveRight,
  Ban,
  PlusCircle,
  Loader2,
  X,
  MapPin,
} from 'lucide-react';
import {
  useOverrideChangeTeacherMutation,
  useOverrideChangeSubjectMutation,
  useOverrideChangeRoomMutation,
  useOverrideSwapLecturesMutation,
  useOverrideMoveLectureMutation,
  useOverrideCancelLectureMutation,
  useOverrideAddExtraLectureMutation,
  useOverrideRevertDayMutation,
  useGetSubjectsQuery,
} from '../../api/apiSlice';
import { TeacherSelect } from '../common/TeacherSelect';
import {
  SlotKind,
  SubGroup,
  type LectureResponse,
} from '@xconnect/contracts';

export type OverrideTab =
  | 'TEACHER'
  | 'ROOM'
  | 'SUBJECT'
  | 'SWAP'
  | 'MOVE'
  | 'CANCEL'
  | 'EXTRA'
  | 'REVERT';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  lecture?: LectureResponse | null;
  batchId?: string;
  batchCode?: string;
  date: string;
  periodNumber?: number;
  availableLecturesOnDay?: LectureResponse[];
}

export const OverrideModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  lecture,
  batchId,
  batchCode,
  date,
  periodNumber = 1,
  availableLecturesOnDay = [],
}) => {
  const [activeTab, setActiveTab] = useState<OverrideTab>(
    lecture ? 'TEACHER' : 'EXTRA',
  );

  // Field states
  const [teacherId, setTeacherId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [roomLabel, setRoomLabel] = useState(lecture?.roomLabel || '');
  const [targetLectureId, setTargetLectureId] = useState('');
  const [targetPeriod, setTargetPeriod] = useState<number>(1);
  const [extraKind, setExtraKind] = useState<SlotKind>(SlotKind.LECTURE);
  const [extraSubGroup, setExtraSubGroup] = useState<SubGroup | 'ALL'>('ALL');
  const [extraRoom, setExtraRoom] = useState('');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: subjectsData } = useGetSubjectsQuery({ active: true, pageSize: 100 });

  const [changeTeacher, { isLoading: isChangingTeacher }] =
    useOverrideChangeTeacherMutation();
  const [changeSubject, { isLoading: isChangingSubject }] =
    useOverrideChangeSubjectMutation();
  const [changeRoom, { isLoading: isChangingRoom }] =
    useOverrideChangeRoomMutation();
  const [swapLectures, { isLoading: isSwapping }] =
    useOverrideSwapLecturesMutation();
  const [moveLecture, { isLoading: isMoving }] =
    useOverrideMoveLectureMutation();
  const [cancelLecture, { isLoading: isCancelling }] =
    useOverrideCancelLectureMutation();
  const [addExtra, { isLoading: isAddingExtra }] =
    useOverrideAddExtraLectureMutation();
  const [revertDay, { isLoading: isReverting }] =
    useOverrideRevertDayMutation();

  const isSubmitting =
    isChangingTeacher ||
    isChangingSubject ||
    isChangingRoom ||
    isSwapping ||
    isMoving ||
    isCancelling ||
    isAddingExtra ||
    isReverting;

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setErrorMsg('A specific reason is required for administrative overrides.');
      return;
    }

    try {
      if (activeTab === 'TEACHER' && lecture) {
        if (!teacherId) throw new Error('Please select a substitute teacher.');
        await changeTeacher({
          lectureId: lecture.id,
          teacherId,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'ROOM' && lecture) {
        await changeRoom({
          lectureId: lecture.id,
          roomLabel: roomLabel.trim() || undefined,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'SUBJECT' && lecture) {
        if (!subjectId) throw new Error('Please select a replacement subject.');
        await changeSubject({
          lectureId: lecture.id,
          subjectId,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'SWAP' && lecture) {
        if (!targetLectureId) throw new Error('Please select a lecture to swap with.');
        await swapLectures({
          lectureId: lecture.id,
          targetLectureId,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'MOVE' && lecture) {
        await moveLecture({
          lectureId: lecture.id,
          targetPeriodNumber: Number(targetPeriod),
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'CANCEL' && lecture) {
        await cancelLecture({
          lectureId: lecture.id,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'EXTRA') {
        const bId = batchId || lecture?.batchId;
        if (!bId) throw new Error('Batch is required for extra lecture.');
        if (!subjectId) throw new Error('Subject is required.');
        if (!teacherId) throw new Error('Teacher is required.');

        await addExtra({
          batchId: bId,
          date,
          periodNumber: Number(targetPeriod || periodNumber),
          durationPeriods: 1,
          kind: extraKind,
          subGroup: extraSubGroup === 'ALL' ? null : extraSubGroup,
          subjectId,
          teacherId,
          room: extraRoom || null,
          reason: trimmedReason,
        }).unwrap();
      } else if (activeTab === 'REVERT') {
        const bId = batchId || lecture?.batchId;
        if (!bId) throw new Error('Batch is required.');
        await revertDay({
          batchId: bId,
          date,
          reason: trimmedReason,
        }).unwrap();
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to apply schedule override.',
      );
    }
  };

  const otherLecturesOnDay = availableLecturesOnDay.filter(
    (l) => l.id !== lecture?.id,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              <span>Schedule Override Dialog</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {batchCode ? `${batchCode} • ` : ''}Date: {date}
              {lecture ? ` • Period ${lecture.periodNumber}` : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Override Action Tabs */}
        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
          {lecture && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('TEACHER')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'TEACHER'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Substitute Teacher</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('ROOM')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'ROOM'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Change Room</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('SUBJECT')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'SUBJECT'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Change Subject</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('SWAP')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'SWAP'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Swap Periods</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('MOVE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'MOVE'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MoveRight className="w-3.5 h-3.5" />
                <span>Move Period</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('CANCEL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'CANCEL'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('EXTRA')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'EXTRA'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add Extra</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('REVERT')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'REVERT'
                ? 'bg-amber-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Revert Day Pattern</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Tab Specific Content */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {activeTab === 'TEACHER' && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Substitute Teacher
              </label>
              <TeacherSelect
                value={teacherId}
                onChange={(id) => setTeacherId(id)}
                placeholder="Select substitute teacher..."
              />
            </div>
          )}

          {activeTab === 'ROOM' && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Room Label (Leave blank to remove room)
              </label>
              <input
                type="text"
                maxLength={20}
                value={roomLabel}
                onChange={(e) => setRoomLabel(e.target.value)}
                placeholder="e.g. KC-204, LAB-3, Seminar Hall"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
              />
            </div>
          )}

          {activeTab === 'SUBJECT' && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                New Subject / Topic
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Select new subject...</option>
                {subjectsData?.items?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'SWAP' && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Swap With Lecture On Same Day
              </label>
              <select
                value={targetLectureId}
                onChange={(e) => setTargetLectureId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Select lecture to swap with...</option>
                {otherLecturesOnDay.map((l) => (
                  <option key={l.id} value={l.id}>
                    P{l.periodNumber}: {l.subjectCode} ({l.teacherName})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'MOVE' && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Target Period Number
              </label>
              <select
                value={targetPeriod}
                onChange={(e) => setTargetPeriod(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'CANCEL' && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
              This will cancel Period {lecture?.periodNumber} ({lecture?.subjectCode})
              for this specific date. Future lectures will remain unchanged.
            </div>
          )}

          {activeTab === 'EXTRA' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Period
                  </label>
                  <select
                    value={targetPeriod}
                    onChange={(e) => setTargetPeriod(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
                      <option key={p} value={p}>
                        Period {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Kind
                  </label>
                  <select
                    value={extraKind}
                    onChange={(e) => setExtraKind(e.target.value as SlotKind)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value={SlotKind.LECTURE}>Lecture (Theory)</option>
                    <option value={SlotKind.LAB}>Lab Practical</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Subject
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">Select subject...</option>
                  {subjectsData?.items?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  Instructor
                </label>
                <TeacherSelect
                  value={teacherId}
                  onChange={(id) => setTeacherId(id)}
                  placeholder="Select teacher..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Sub-Group
                  </label>
                  <select
                    value={extraSubGroup}
                    onChange={(e) => setExtraSubGroup(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="ALL">Entire Batch</option>
                    <option value={SubGroup.G1}>Group 1</option>
                    <option value={SubGroup.G2}>Group 2</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Room (Optional)
                  </label>
                  <input
                    type="text"
                    value={extraRoom}
                    onChange={(e) => setExtraRoom(e.target.value)}
                    placeholder="e.g. Room 201"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'REVERT' && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
              Reverting will discard all individual overrides for this date and
              regenerate all lectures strictly according to the active timetable.
            </div>
          )}

          {/* Mandatory Reason */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Reason for Override (Required for Audit Trail)
            </label>
            <input
              type="text"
              placeholder="e.g. Faculty medical leave, laboratory guest lecture, room maintenance"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Apply Override</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
