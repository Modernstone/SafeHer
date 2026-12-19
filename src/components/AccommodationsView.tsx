import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileCheck,
  Flag,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import { INDIA_CITIES } from '../data/seedCatalog';
import type {
  Accommodation,
  PropertyReview,
  StayType,
  VerificationDocument,
} from '../types/platform';
import { validateAccommodationInput } from '../utils/validation';

interface AccommodationsViewProps {
  accommodations: Accommodation[];
  reviewsByProperty: Record<string, PropertyReview[]>;
  isSignedIn: boolean;
  defaultCity: string;
  onSignIn: () => void;
  onLoadReviews: (propertyId: string) => Promise<void>;
  onCreateProperty: (input: {
    name: string;
    stayType: StayType;
    city: string;
    locality: string;
    address: string;
    lat: number;
    lng: number;
    priceInr: number;
    priceUnit: 'month' | 'night';
    womenOnly: boolean;
    amenities: string[];
    safetySummary: string;
    docType: VerificationDocument['docType'];
    referenceNumber: string;
    documentSummary: string;
  }) => Promise<void>;
  onSubmitEnquiry: (input: {
    property: Accommodation;
    moveInDate: string;
    durationNote: string;
    message: string;
  }) => Promise<void>;
  onSubmitReview: (input: {
    propertyId: string;
    safetyRating: number;
    comment: string;
  }) => Promise<void>;
  onReportProperty: (input: {
    property: Accommodation;
    reason: 'misleading_safety' | 'unverified_claim' | 'harassment' | 'unsafe_premises';
    details: string;
  }) => Promise<void>;
}

const STAY_TYPE_LABELS: Record<StayType, string> = {
  home: 'Residential Home',
  pg: 'Working Women PG',
  hostel: 'Women Hostel',
  short_stay: 'Short Stay',
};

function StayImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full aspect-[4/3] bg-gradient-to-br from-[#15151d] to-[#0e0e13] flex flex-col items-center justify-center p-4 text-zinc-400">
        <Building2 className="w-8 h-8 mb-1.5 text-violet-400" />
        <span className="text-xs font-medium text-center">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full aspect-[4/3] object-cover bg-[#15151d]"
    />
  );
}

export function AccommodationsView({
  accommodations,
  reviewsByProperty,
  isSignedIn,
  defaultCity,
  onSignIn,
  onLoadReviews,
  onCreateProperty,
  onSubmitEnquiry,
  onSubmitReview,
  onReportProperty,
}: AccommodationsViewProps) {
  const [cityFilter, setCityFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | StayType>('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [womenOnlyFilter, setWomenOnlyFilter] = useState(false);
  const [maxPrice, setMaxPrice] = useState<number>(30000);
  const [searchText, setSearchText] = useState('');

  const [selectedStay, setSelectedStay] = useState<Accommodation | null>(null);
  const [showListModal, setShowListModal] = useState(false);

  // Enquiry / Review / Report states
  const [moveInDate, setMoveInDate] = useState('2027-01-01');
  const [durationNote, setDurationNote] = useState('6 months');
  const [enquiryMsg, setEnquiryMsg] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reportReason, setReportReason] = useState<
    'misleading_safety' | 'unverified_claim' | 'harassment' | 'unsafe_premises'
  >('misleading_safety');
  const [reportDetails, setReportDetails] = useState('');
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);

  // New Property Form states
  const [pName, setPName] = useState('');
  const [pType, setPType] = useState<StayType>('pg');
  const [pCity, setPCity] = useState(defaultCity);
  const [pLocality, setPLocality] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pPrice, setPPrice] = useState('14000');
  const [pUnit, setPUnit] = useState<'month' | 'night'>('month');
  const [pWomenOnly, setPWomenOnly] = useState(true);
  const [pAmenities, setPAmenities] = useState('24x7 Security Guard, CCTV, Biometric Entry');
  const [pSafetySummary, setPSafetySummary] = useState('');
  const [docType, setDocType] = useState<VerificationDocument['docType']>('police_noc');
  const [docRef, setDocRef] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return accommodations.filter((item) => {
      if (cityFilter !== 'All' && item.city !== cityFilter) return false;
      if (typeFilter !== 'all' && item.stayType !== typeFilter) return false;
      if (verifiedOnly && item.verificationStatus !== 'verified') return false;
      if (womenOnlyFilter && !item.womenOnly) return false;
      if (item.priceInr > maxPrice) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.locality.toLowerCase().includes(q) &&
        !item.city.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [accommodations, cityFilter, typeFilter, verifiedOnly, womenOnlyFilter, maxPrice, searchText]);

  const handleOpenDetail = (stay: Accommodation) => {
    setSelectedStay(stay);
    setDetailFeedback(null);
    void onLoadReviews(stay.id);
  };

  const handleCreatePropertySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cityObj = INDIA_CITIES.find((c) => c.name === pCity) ?? INDIA_CITIES[0];
    const priceNum = Number(pPrice);
    const check = validateAccommodationInput({
      name: pName,
      city: pCity,
      locality: pLocality,
      address: pAddress,
      priceInr: priceNum,
      safetySummary: pSafetySummary,
      lat: cityObj.center.lat,
      lng: cityObj.center.lng,
    });
    if (!check.valid) {
      setFormError(check.error ?? 'Invalid property fields.');
      return;
    }
    if (docRef.trim().length < 3 || docSummary.trim().length < 5) {
      setFormError('Verification document reference number and summary are required.');
      return;
    }

    setFormBusy(true);
    try {
      await onCreateProperty({
        name: pName.trim(),
        stayType: pType,
        city: pCity,
        locality: pLocality.trim(),
        address: pAddress.trim(),
        lat: Number((cityObj.center.lat + (Math.random() - 0.5) * 0.015).toFixed(6)),
        lng: Number((cityObj.center.lng + (Math.random() - 0.5) * 0.015).toFixed(6)),
        priceInr: priceNum,
        priceUnit: pUnit,
        womenOnly: pWomenOnly,
        amenities: pAmenities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        safetySummary: pSafetySummary.trim(),
        docType,
        referenceNumber: docRef.trim(),
        documentSummary: docSummary.trim(),
      });
      setShowListModal(false);
      setPName('');
      setPLocality('');
      setPAddress('');
      setPSafetySummary('');
      setDocRef('');
      setDocSummary('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register property.');
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Provider Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">
            Verified Homes, PGs, Hostels & Short Stays
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Properties receive a Verified label only after administrator review of submitted safety and ownership documents.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!isSignedIn) {
              onSignIn();
              return;
            }
            setShowListModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          List Property & Submit Verification
        </button>
      </div>

      {/* Filters */}
      <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <label htmlFor="stay-search" className="sr-only">
              Search locality or property name
            </label>
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="stay-search"
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search locality or stay name..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-white/10 bg-[#15151d] text-sm text-zinc-50 placeholder:text-zinc-500"
            />
          </div>

          <select
            aria-label="Filter stays by city"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
          >
            <option value="All">All Indian Cities</option>
            {INDIA_CITIES.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#15151d] px-3 py-2">
            <label htmlFor="stay-max-price" className="text-xs text-zinc-300 whitespace-nowrap">
              Max ₹{maxPrice.toLocaleString('en-IN')}
            </label>
            <input
              id="stay-max-price"
              type="range"
              min={2000}
              max={40000}
              step={1000}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="rounded border-white/20 bg-[#15151d] accent-blue-500"
              />
              Verified only
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={womenOnlyFilter}
                onChange={(e) => setWomenOnlyFilter(e.target.checked)}
                className="rounded border-white/20 bg-[#15151d] accent-violet-500"
              />
              Women-only
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {(['all', 'pg', 'hostel', 'home', 'short_stay'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap border ${
                typeFilter === t
                  ? 'bg-violet-600 text-white border-violet-500'
                  : 'bg-[#15151d] text-zinc-300 border-white/10 hover:text-white hover:bg-[#1c1c26]'
              }`}
            >
              {t === 'all' ? 'All Stay Types' : STAY_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      {/* Listings Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#0e0e13] border border-dashed border-white/15 rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-100">No accommodations match the active filters</p>
          <button
            type="button"
            onClick={() => {
              setCityFilter('All');
              setTypeFilter('all');
              setVerifiedOnly(false);
              setWomenOnlyFilter(false);
              setMaxPrice(30000);
              setSearchText('');
            }}
            className="text-xs font-semibold text-blue-400 hover:text-blue-300 underline"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((stay) => (
            <article
              key={stay.id}
              className="bg-[#0e0e13] border border-white/10 hover:border-violet-500/40 transition-colors rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <StayImage src={stay.imageUrl} alt={stay.name} />
                <div className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-zinc-50 leading-snug">
                      {stay.name}
                    </h3>
                    <span className="font-mono-tabular text-sm font-bold text-zinc-50 shrink-0 whitespace-nowrap">
                      ₹{stay.priceInr.toLocaleString('en-IN')}/{stay.priceUnit}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                    <span>{STAY_TYPE_LABELS[stay.stayType]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {stay.locality}, {stay.city}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        stay.verificationStatus === 'verified'
                          ? 'text-blue-400'
                          : stay.verificationStatus === 'rejected'
                            ? 'text-red-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {stay.verificationStatus === 'verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : stay.verificationStatus === 'rejected' ? (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {stay.verificationStatus === 'verified'
                        ? 'Admin Verified'
                        : stay.verificationStatus === 'pending_review'
                          ? 'Pending Verification'
                          : stay.verificationStatus === 'rejected'
                            ? 'Rejected'
                            : 'Unverified'}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
                    {stay.safetySummary}
                  </p>

                  <p className="text-xs text-zinc-400 truncate">
                    {stay.amenities.slice(0, 4).join(' · ')}
                  </p>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  {stay.womenOnly ? 'Women-Only Residence' : 'Co-Ed Safe Wing'}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenDetail(stay)}
                  className="text-xs font-semibold text-violet-400 hover:text-violet-300"
                >
                  View Safety & Enquire
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Property Details Modal */}
      {selectedStay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stay-detail-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#0e0e13] border border-white/10 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h3 id="stay-detail-title" className="text-base font-bold text-zinc-50">
                  {selectedStay.name}
                </h3>
                <p className="text-xs text-zinc-400">
                  {selectedStay.address} · ₹{selectedStay.priceInr.toLocaleString('en-IN')}/
                  {selectedStay.priceUnit}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close stay details"
                onClick={() => setSelectedStay(null)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="rounded-xl border border-white/10 bg-[#15151d] p-3.5 text-xs space-y-1">
                <p className="font-semibold text-zinc-50 flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-blue-400" />
                  Verification Status: {selectedStay.verificationStatus.replace('_', ' ')}
                </p>
                <p className="text-zinc-400">{selectedStay.verificationNotes}</p>
                <p className="text-zinc-300 pt-1">{selectedStay.safetySummary}</p>
              </div>

              {detailFeedback && (
                <p className="text-xs font-medium text-blue-200 bg-blue-950/50 border border-blue-500/40 rounded-xl px-3.5 py-2.5">
                  {detailFeedback}
                </p>
              )}

              {/* Booking Enquiry */}
              <div className="border border-white/10 bg-[#15151d]/60 rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-semibold text-zinc-50">Send Booking Enquiry</h4>
                {!isSignedIn ? (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
                  >
                    Sign in with Google to Enquire
                  </button>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (enquiryMsg.trim().length < 3) {
                        setDetailFeedback('Please enter a short message for the host.');
                        return;
                      }
                      setDetailBusy(true);
                      try {
                        await onSubmitEnquiry({
                          property: selectedStay,
                          moveInDate,
                          durationNote,
                          message: enquiryMsg.trim(),
                        });
                        setEnquiryMsg('');
                        setDetailFeedback('Booking enquiry sent to the accommodation provider.');
                      } catch (err) {
                        setDetailFeedback(
                          err instanceof Error ? err.message : 'Unable to send enquiry.'
                        );
                      } finally {
                        setDetailBusy(false);
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        aria-label="Preferred move-in date"
                        value={moveInDate}
                        onChange={(e) => setMoveInDate(e.target.value)}
                        className="rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50"
                      />
                      <input
                        type="text"
                        aria-label="Stay duration"
                        value={durationNote}
                        onChange={(e) => setDurationNote(e.target.value)}
                        placeholder="Duration (e.g. 6 months)"
                        className="rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50 placeholder:text-zinc-500"
                      />
                    </div>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={enquiryMsg}
                      onChange={(e) => setEnquiryMsg(e.target.value)}
                      placeholder="Ask about security deposit, single room availability, or shift timings..."
                      className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50 placeholder:text-zinc-500"
                    />
                    <button
                      type="submit"
                      disabled={detailBusy}
                      className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
                    >
                      Send Enquiry
                    </button>
                  </form>
                )}
              </div>

              {/* Reviews */}
              <div className="border border-white/10 bg-[#15151d]/60 rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-semibold text-zinc-50 flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-amber-400" />
                  Resident Safety Reviews ({(reviewsByProperty[selectedStay.id] ?? []).length})
                </h4>
                <div className="space-y-2">
                  {(reviewsByProperty[selectedStay.id] ?? []).map((r) => (
                    <div key={r.id} className="text-xs border-b border-white/10 pb-2">
                      <p className="font-semibold text-zinc-100">
                        {r.authorName} · {r.safetyRating}/5 safety rating
                      </p>
                      <p className="text-zinc-300 mt-0.5">{r.comment}</p>
                    </div>
                  ))}
                </div>
                {isSignedIn && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (reviewComment.trim().length < 3) return;
                      setDetailBusy(true);
                      try {
                        await onSubmitReview({
                          propertyId: selectedStay.id,
                          safetyRating: reviewRating,
                          comment: reviewComment.trim(),
                        });
                        setReviewComment('');
                        setDetailFeedback('Safety review published.');
                      } catch (err) {
                        setDetailFeedback(
                          err instanceof Error ? err.message : 'Unable to post review.'
                        );
                      } finally {
                        setDetailBusy(false);
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2 pt-1"
                  >
                    <select
                      aria-label="Safety rating"
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="rounded-xl border border-white/10 bg-[#15151d] px-2.5 py-2 text-xs text-zinc-50"
                    >
                      <option value={5}>5 / 5 Safe</option>
                      <option value={4}>4 / 5 Good</option>
                      <option value={3}>3 / 5 Fair</option>
                      <option value={2}>2 / 5 Caution</option>
                      <option value={1}>1 / 5 Unsafe</option>
                    </select>
                    <input
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share security & neighbourhood feedback..."
                      className="flex-1 rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50 placeholder:text-zinc-500"
                    />
                    <button
                      type="submit"
                      disabled={detailBusy}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shrink-0"
                    >
                      Post Review
                    </button>
                  </form>
                )}
              </div>

              {/* Report Misleading / Unsafe Listing */}
              {isSignedIn && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (reportDetails.trim().length < 5) {
                      setDetailFeedback('Please enter at least 5 characters explaining the safety report.');
                      return;
                    }
                    setDetailBusy(true);
                    try {
                      await onReportProperty({
                        property: selectedStay,
                        reason: reportReason,
                        details: reportDetails.trim(),
                      });
                      setReportDetails('');
                      setDetailFeedback('Listing report submitted for administrator moderation.');
                    } catch (err) {
                      setDetailFeedback(
                        err instanceof Error ? err.message : 'Unable to submit report.'
                      );
                    } finally {
                      setDetailBusy(false);
                    }
                  }}
                  className="border border-red-500/35 bg-red-950/35 rounded-xl p-3.5 space-y-2"
                >
                  <p className="text-xs font-semibold text-red-200 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5" />
                    Report Safety Concern or False Claim
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Report reason"
                      value={reportReason}
                      onChange={(e) =>
                        setReportReason(
                          e.target.value as
                            | 'misleading_safety'
                            | 'unverified_claim'
                            | 'harassment'
                            | 'unsafe_premises'
                        )
                      }
                      className="rounded-xl border border-red-500/30 bg-[#15151d] px-2.5 py-1.5 text-xs text-zinc-50"
                    >
                      <option value="misleading_safety">Misleading Safety Info</option>
                      <option value="unverified_claim">False Verification Claim</option>
                      <option value="unsafe_premises">Unsafe Premises</option>
                      <option value="harassment">Harassment Concern</option>
                    </select>
                    <input
                      type="text"
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Describe issue for admin review..."
                      className="flex-1 rounded-xl border border-red-500/30 bg-[#15151d] px-3 py-1.5 text-xs text-zinc-50 placeholder:text-zinc-500"
                    />
                    <button
                      type="submit"
                      disabled={detailBusy}
                      className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold shrink-0"
                    >
                      Report
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* List Property & Verification Modal */}
      {showListModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-property-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#0e0e13] border border-white/10 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h3 id="list-property-title" className="text-base font-bold text-zinc-50">
                  Register Property & Submit Verification Docs
                </h3>
                <p className="text-xs text-zinc-400">
                  All new listings start in Pending Review until approved by an administrator.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close registration modal"
                onClick={() => setShowListModal(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreatePropertySubmit(e)} className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prop-name" className="block text-xs font-medium text-zinc-300 mb-1">
                    Property Name
                  </label>
                  <input
                    id="prop-name"
                    type="text"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g. Kaveri Women's PG"
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label htmlFor="prop-type" className="block text-xs font-medium text-zinc-300 mb-1">
                    Stay Type
                  </label>
                  <select
                    id="prop-type"
                    value={pType}
                    onChange={(e) => setPType(e.target.value as StayType)}
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
                  >
                    <option value="pg">Working Women PG</option>
                    <option value="hostel">Women Hostel</option>
                    <option value="home">Residential Home</option>
                    <option value="short_stay">Short Stay</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prop-city" className="block text-xs font-medium text-zinc-300 mb-1">
                    City
                  </label>
                  <select
                    id="prop-city"
                    value={pCity}
                    onChange={(e) => setPCity(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
                  >
                    {INDIA_CITIES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prop-locality" className="block text-xs font-medium text-zinc-300 mb-1">
                    Locality / Neighbourhood
                  </label>
                  <input
                    id="prop-locality"
                    type="text"
                    value={pLocality}
                    onChange={(e) => setPLocality(e.target.value)}
                    placeholder="e.g. Koramangala 4th Block"
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prop-address" className="block text-xs font-medium text-zinc-300 mb-1">
                  Full Address
                </label>
                <input
                  id="prop-address"
                  type="text"
                  value={pAddress}
                  onChange={(e) => setPAddress(e.target.value)}
                  placeholder="Street, landmark, PIN code"
                  className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prop-price" className="block text-xs font-medium text-zinc-300 mb-1">
                    Price (INR ₹)
                  </label>
                  <input
                    id="prop-price"
                    type="number"
                    min={500}
                    max={500000}
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="prop-unit" className="block text-xs font-medium text-zinc-300 mb-1">
                    Billing Cycle
                  </label>
                  <select
                    id="prop-unit"
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value as 'month' | 'night')}
                    className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
                  >
                    <option value="month">Per Month</option>
                    <option value="night">Per Night</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="prop-amenities" className="block text-xs font-medium text-zinc-300 mb-1">
                  Safety Facilities (comma-separated)
                </label>
                <input
                  id="prop-amenities"
                  type="text"
                  value={pAmenities}
                  onChange={(e) => setPAmenities(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
                />
              </div>

              <div>
                <label htmlFor="prop-safety-summary" className="block text-xs font-medium text-zinc-300 mb-1">
                  Safety & Transit Summary
                </label>
                <textarea
                  id="prop-safety-summary"
                  rows={2}
                  value={pSafetySummary}
                  onChange={(e) => setPSafetySummary(e.target.value)}
                  placeholder="Describe warden availability, entry locks, and metro proximity..."
                  className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={pWomenOnly}
                  onChange={(e) => setPWomenOnly(e.target.checked)}
                  className="accent-violet-500"
                />
                Women-Only Residence
              </label>

              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <p className="text-xs font-semibold text-zinc-50 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-violet-400" />
                  Verification Document Submission (Admin Audited)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    aria-label="Document type"
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as VerificationDocument['docType'])}
                    className="rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50"
                  >
                    <option value="police_noc">Police Verification / NOC</option>
                    <option value="ownership_deed">Ownership / Lease Deed</option>
                    <option value="fire_safety">Fire Safety Certificate</option>
                    <option value="business_id">Trade / PG Registration</option>
                  </select>
                  <input
                    type="text"
                    value={docRef}
                    onChange={(e) => setDocRef(e.target.value)}
                    placeholder="Document Reference No."
                    className="rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50 placeholder:text-zinc-500 font-mono-tabular"
                  />
                </div>
                <input
                  type="text"
                  value={docSummary}
                  onChange={(e) => setDocSummary(e.target.value)}
                  placeholder="Issuing authority & validity details"
                  className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-xs text-zinc-50 placeholder:text-zinc-500"
                />
              </div>

              {formError && (
                <p className="text-xs text-red-200 bg-red-950/50 border border-red-500/40 rounded-xl px-3 py-2">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={formBusy}
                className="w-full py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500 disabled:opacity-60"
              >
                {formBusy ? 'Submitting Listing...' : 'Submit Property for Verification'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
