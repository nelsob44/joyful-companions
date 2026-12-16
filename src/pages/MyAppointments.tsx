import { useContext, useEffect, useRef, useState } from "react";
import { AppContext } from "../context/AppContext";
import { toast } from "react-toastify";
import axios from "axios";
import type { Companion } from "../types";
import { useNavigate } from "react-router-dom";

type Appointment = {
  _id: string;
  companionId: string;
  companionData: Companion;
  slotDate: string;
  slotTime: string;
  slotEndTime?: string;
  cancelled?: boolean;
};

const PAGE_SIZE = 5;

const parseTimeMinutes = (time: string) => {
  const match = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(time);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
  }
  return hour * 60 + minute;
};

const formatAppointmentDate = (slotDate: string) => {
  const match = /^(\d{1,2})_(\d{1,2})_(\d{4})$/.exec(slotDate);
  if (!match) return slotDate;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return slotDate;
  }

  const suffix =
    day % 100 >= 11 && day % 100 <= 13
      ? "th"
      : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  const monthName = date.toLocaleDateString("en-GB", { month: "short" });
  return `${day}${suffix} ${monthName} ${year}`;
};

const isUpcoming = (appointment: Appointment) => {
  const match = /^(\d{1,2})_(\d{1,2})_(\d{4})$/.exec(appointment.slotDate);
  const minutes = parseTimeMinutes(appointment.slotTime);
  if (!match || minutes === null) return false;

  const [, dayText, monthText, yearText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const start = new Date(year, month - 1, day);
  if (
    start.getFullYear() !== year ||
    start.getMonth() !== month - 1 ||
    start.getDate() !== day
  ) {
    return false;
  }
  start.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return start.getTime() > Date.now();
};

const MyAppointments = () => {
  const { backendUrl, token } = useContext(AppContext);
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [upcomingPage, setUpcomingPage] = useState(0);
  const [pastPage, setPastPage] = useState(0);
  const [appointmentToCancel, setAppointmentToCancel] =
    useState<Appointment | null>(null);
  const [pendingAppointmentId, setPendingAppointmentId] = useState<
    string | null
  >(null);
  const keepAppointmentButtonRef = useRef<HTMLButtonElement>(null);
  const confirmCancellationButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!token) return;

    axios
      .get(backendUrl + "/api/user/appointments", { headers: { token } })
      .then(({ data }) => {
        if (data.success) {
          setAppointments([...data.appointments].reverse());
          setUpcomingPage(0);
          setPastPage(0);
        } else {
          toast.error(data.message);
        }
      })
      .catch((error) => {
        toast.error(error.message);
      });
  }, [backendUrl, token]);

  useEffect(() => {
    if (!appointmentToCancel) return;
    keepAppointmentButtonRef.current?.focus();
  }, [appointmentToCancel]);

  useEffect(() => {
    if (!appointmentToCancel) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (pendingAppointmentId !== appointmentToCancel._id) {
          setAppointmentToCancel(null);
        }
        return;
      }

      if (event.key === "Tab") {
        const keepButton = keepAppointmentButtonRef.current;
        const confirmButton = confirmCancellationButtonRef.current;
        if (event.shiftKey && document.activeElement === keepButton) {
          event.preventDefault();
          confirmButton?.focus();
        } else if (
          !event.shiftKey &&
          document.activeElement === confirmButton
        ) {
          event.preventDefault();
          keepButton?.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [appointmentToCancel, pendingAppointmentId]);

  const cancelAppointment = async () => {
    if (!token || !appointmentToCancel) return;
    const appointmentId = appointmentToCancel._id;
    setPendingAppointmentId(appointmentId);

    try {
      const { data } = await axios.post(
        backendUrl + "/api/user/cancel-appointment",
        { appointmentId },
        { headers: { token } },
      );
      if (data.success) {
        setAppointments((current) =>
          current.map((appointment) =>
            appointment._id === appointmentId
              ? { ...appointment, cancelled: true }
              : appointment,
          ),
        );
        toast.success(data.message);
        setAppointmentToCancel(null);
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPendingAppointmentId(null);
    }
  };

  const upcomingAppointments = appointments.filter(isUpcoming);
  const pastAppointments = appointments.filter(
    (appointment) => !isUpcoming(appointment),
  );
  const upcomingPageCount = Math.ceil(upcomingAppointments.length / PAGE_SIZE);
  const pastPageCount = Math.ceil(pastAppointments.length / PAGE_SIZE);
  const visibleUpcomingAppointments = upcomingAppointments.slice(
    upcomingPage * PAGE_SIZE,
    (upcomingPage + 1) * PAGE_SIZE,
  );
  const visiblePastAppointments = pastAppointments.slice(
    pastPage * PAGE_SIZE,
    (pastPage + 1) * PAGE_SIZE,
  );

  const renderAppointment = (item: Appointment) => {
    const companionName =
      `${item.companionData.firstName ?? ""} ${item.companionData.lastName ?? ""}`.trim() ||
      item.companionData.name ||
      "Companion";

    return (
      <div
        className="grid grid-cols-[1fr_2fr] gap-4 sm:flex sm:gap-6 py-2 border-b"
        key={item._id}
      >
        <div>
          <img
            className="w-32 bg-indigo-50"
            src={item.companionData.image}
            alt={companionName}
          />
        </div>
        <div className="flex-1 text-sm text-zinc-600">
          <p className="text-neutral-800 font-semibold">{companionName}</p>
          <p>{item.companionData.location}</p>
          {item.companionData.phone && (
            <p className="text-xs">
              Phone:{" "}
              <a
                className="text-primary underline"
                href={`tel:${item.companionData.phone}`}
              >
                {item.companionData.phone}
              </a>
            </p>
          )}
          <p className="text-zinc-700 font-medium mt-1">Address: </p>
          <p className="text-xs">{item.companionData.address.line1}</p>
          <p className="text-xs">{item.companionData.address.line2}</p>
          <p className="text-xs mt-1">
            <span className="text-sm text-neutral-700 font-medium">
              Date & Time:{" "}
            </span>{" "}
            {formatAppointmentDate(item.slotDate)} | {item.slotTime}
            {item.slotEndTime ? ` - ${item.slotEndTime}` : ""}
          </p>
        </div>
        <div className="flex flex-col gap-2 justify-end">
          {item.cancelled ? (
            <p className="text-sm text-red-600">Cancelled</p>
          ) : isUpcoming(item) ? (
            <>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/appointment/${item.companionId}?rescheduleId=${item._id}`,
                  )
                }
                className="text-sm text-white text-center min-w-40 py-2 border border-primary bg-primary hover:bg-white hover:text-primary transition-colors duration-300"
              >
                Change Appointment
              </button>
              <button
                type="button"
                onClick={() => setAppointmentToCancel(item)}
                disabled={pendingAppointmentId === item._id}
                className="text-sm text-white text-center min-w-40 py-2 border border-red-600 bg-red-600 hover:bg-white hover:text-red-600 transition-colors duration-300 disabled:opacity-50"
              >
                Cancel Appointment
              </button>
            </>
          ) : (
            <p className="text-sm text-gray-500">Past appointment</p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <p className="pb-3 mt-12 font-medium text-zinc-700 border-b">
        My Appointments
      </p>
      <section>
        <h2 className="mt-6 mb-2 font-medium text-zinc-700">
          Upcoming Appointments
        </h2>
        {visibleUpcomingAppointments.length > 0 ? (
          visibleUpcomingAppointments.map(renderAppointment)
        ) : (
          <p className="py-3 text-sm text-gray-500">
            No upcoming appointments.
          </p>
        )}
        {upcomingPageCount > 1 && (
          <div className="flex items-center justify-center gap-4 py-4">
            <button
              type="button"
              onClick={() => setUpcomingPage((page) => page - 1)}
              disabled={upcomingPage === 0}
              className="px-3 py-1 border rounded disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-sm text-gray-600">
              Page {upcomingPage + 1} of {upcomingPageCount}
            </span>
            <button
              type="button"
              onClick={() => setUpcomingPage((page) => page + 1)}
              disabled={upcomingPage >= upcomingPageCount - 1}
              className="px-3 py-1 border rounded disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </section>
      {appointmentToCancel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            if (pendingAppointmentId !== appointmentToCancel._id) {
              setAppointmentToCancel(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-appointment-title"
            aria-describedby="cancel-appointment-description"
            className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="cancel-appointment-title"
              className="text-lg font-semibold text-gray-900"
            >
              Cancel appointment?
            </h2>
            <p
              id="cancel-appointment-description"
              className="mt-3 text-sm text-gray-600"
            >
              Cancel your appointment with{" "}
              <span className="font-medium">
                {appointmentToCancel.companionData.name}
              </span>{" "}
              on {formatAppointmentDate(appointmentToCancel.slotDate)} at{" "}
              {appointmentToCancel.slotTime}
              {appointmentToCancel.slotEndTime
                ? ` - ${appointmentToCancel.slotEndTime}`
                : ""}
              ?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                ref={keepAppointmentButtonRef}
                type="button"
                onClick={() => setAppointmentToCancel(null)}
                disabled={pendingAppointmentId === appointmentToCancel._id}
                className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Keep Appointment
              </button>
              <button
                ref={confirmCancellationButtonRef}
                type="button"
                onClick={cancelAppointment}
                disabled={pendingAppointmentId === appointmentToCancel._id}
                className="rounded bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50"
              >
                {pendingAppointmentId === appointmentToCancel._id
                  ? "Cancelling..."
                  : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}
      <section>
        <h2 className="mt-8 mb-2 font-medium text-zinc-700">
          Past Appointments
        </h2>
        {visiblePastAppointments.length > 0 ? (
          visiblePastAppointments.map(renderAppointment)
        ) : (
          <p className="py-3 text-sm text-gray-500">No past appointments.</p>
        )}
        {pastPageCount > 1 && (
          <div className="flex items-center justify-center gap-4 py-4">
            <button
              type="button"
              onClick={() => setPastPage((page) => page - 1)}
              disabled={pastPage === 0}
              className="px-3 py-1 border rounded disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-sm text-gray-600">
              Page {pastPage + 1} of {pastPageCount}
            </span>
            <button
              type="button"
              onClick={() => setPastPage((page) => page + 1)}
              disabled={pastPage >= pastPageCount - 1}
              className="px-3 py-1 border rounded disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export default MyAppointments;
