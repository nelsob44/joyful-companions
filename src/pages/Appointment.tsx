import { AppContext } from "../context/AppContext";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useContext, useEffect, useMemo, useState } from "react";
import { assets } from "../assets/assets_frontend/assets";
import RelatedCompanions from "../components/RelatedCompanions";
import { toast } from "react-toastify";
import axios from "axios";

type TimeSlot = {
  time: string;
  label: string;
};

type CompanionDaySlots = {
  date: Date;
  slots: TimeSlot[];
  bookedMinutes: number[];
};

type Appointment = {
  _id: string;
  companionId: string;
  cancelled?: boolean;
  slotDate: string;
  slotTime: string;
  slotEndTime?: string;
};

const OPEN_HOUR = 10;
const CLOSE_HOUR = 21;

const parseTimeMinutes = (time: string): number | null => {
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

const formatSlotTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(
    minutes % 60,
  ).padStart(2, "0")}`;

const formatTimeLabel = (minutes: number) =>
  new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(
    [],
    { hour: "numeric", minute: "2-digit" },
  );

const isRangeAvailable = (
  startMinutes: number,
  endMinutes: number,
  bookedMinutes: number[],
) => {
  for (let hour = startMinutes; hour < endMinutes; hour += 60) {
    if (bookedMinutes.some((booked) => booked >= hour && booked < hour + 60)) {
      return false;
    }
  }
  return true;
};

const isUpcomingAppointment = (appointment: Appointment) => {
  const dateParts = /^(\d{1,2})_(\d{1,2})_(\d{4})$/.exec(appointment.slotDate);
  const minutes = parseTimeMinutes(appointment.slotTime);
  if (!dateParts || minutes === null) return false;

  const [, dayText, monthText, yearText] = dateParts;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return false;
  }
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date.getTime() > Date.now();
};

const Appointment = () => {
  const { companionId } = useParams();
  const [searchParams] = useSearchParams();
  const rescheduleId = searchParams.get("rescheduleId");
  const { companions, currencySymbol, backendUrl, token, getCompanionsData } =
    useContext(AppContext);
  const daysOfWeek = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const navigate = useNavigate();
  const companionInfo = companions.find((comp) => comp._id === companionId);
  const [slotIndex, setSlotIndex] = useState(0);
  const [slotTime, setSlotTime] = useState("");
  const [slotEndTime, setSlotEndTime] = useState("");
  const [rescheduleAppointment, setRescheduleAppointment] =
    useState<Appointment | null>(null);

  useEffect(() => {
    if (!rescheduleId || !token) return;

    axios
      .get(backendUrl + "/api/user/appointments", { headers: { token } })
      .then(({ data }) => {
        if (!data.success) {
          toast.error(data.message);
          return;
        }

        const appointment = data.appointments.find(
          (item: Appointment) => item._id === rescheduleId,
        );
        if (
          !appointment ||
          appointment.companionId !== companionId ||
          appointment.cancelled ||
          !isUpcomingAppointment(appointment)
        ) {
          toast.error("This appointment cannot be changed");
          return;
        }
        setRescheduleAppointment(appointment);
      })
      .catch((error) => {
        toast.error(error.message);
      });
  }, [backendUrl, companionId, rescheduleId, token]);

  const companionSlots = useMemo(() => {
    if (!companionInfo || companionInfo.available === false) return [];

    const today = new Date();
    const availableDays: CompanionDaySlots[] = [];

    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const date = new Date(today);
      date.setDate(today.getDate() + dayOffset);
      date.setHours(0, 0, 0, 0);

      const slotDate = `${date.getDate()}_${date.getMonth() + 1}_${date.getFullYear()}`;
      let bookedMinutes = (companionInfo.slots_booked?.[slotDate] ?? [])
        .map(parseTimeMinutes)
        .filter((minutes): minutes is number => minutes !== null);
      if (
        rescheduleAppointment?.companionId === companionId &&
        rescheduleAppointment.slotDate === slotDate
      ) {
        const oldStart = parseTimeMinutes(rescheduleAppointment.slotTime);
        const oldEnd = parseTimeMinutes(rescheduleAppointment.slotEndTime ?? "");
        if (oldStart !== null) {
          bookedMinutes = bookedMinutes.filter((minutes) =>
            oldEnd === null
              ? minutes !== oldStart
              : minutes < oldStart || minutes >= oldEnd,
          );
        }
      }
      const firstHour =
        dayOffset === 0
          ? Math.max(OPEN_HOUR, today.getHours() + 1)
          : OPEN_HOUR;
      const slots: TimeSlot[] = [];

      for (let hour = firstHour; hour <= CLOSE_HOUR - 2; hour++) {
        const startMinutes = hour * 60;
        if (
          !isRangeAvailable(
            startMinutes,
            startMinutes + 120,
            bookedMinutes,
          )
        ) {
          continue;
        }

        slots.push({
          time: formatSlotTime(startMinutes),
          label: formatTimeLabel(startMinutes),
        });
      }

      if (slots.length > 0) {
        availableDays.push({ date, slots, bookedMinutes });
      }
    }

    return availableDays;
  }, [companionId, companionInfo, rescheduleAppointment]);

  const selectedDay = companionSlots[slotIndex];
  const selectedStartMinutes = parseTimeMinutes(slotTime);
  const endTimes: number[] = [];

  if (
    selectedDay &&
    selectedStartMinutes !== null &&
    selectedDay.slots.some((slot) => slot.time === slotTime)
  ) {
    for (
      let endMinutes = selectedStartMinutes + 120;
      endMinutes <= CLOSE_HOUR * 60;
      endMinutes += 60
    ) {
      if (
        !isRangeAvailable(
          selectedStartMinutes,
          endMinutes,
          selectedDay.bookedMinutes,
        )
      ) {
        break;
      }
      endTimes.push(endMinutes);
    }
  }

  const selectedEndMinutes = parseTimeMinutes(slotEndTime);
  const isBookingRangeValid =
    (!rescheduleId ||
      (rescheduleAppointment?._id === rescheduleId &&
        rescheduleAppointment.companionId === companionId)) &&
    selectedStartMinutes !== null &&
    selectedEndMinutes !== null &&
    endTimes.includes(selectedEndMinutes);

  const bookAppointment = async () => {
    if (!token) {
      toast.warn("Login to book appointment");
      return navigate("/login");
    }

    if (!selectedDay || !isBookingRangeValid) {
      toast.warn("Select a start and end time");
      return;
    }

    try {
      const date = selectedDay.date;
      const slotDate = `${date.getDate()}_${date.getMonth() + 1}_${date.getFullYear()}`;

      const { data } = await axios.post(
        backendUrl +
          (rescheduleId
            ? "/api/user/change-appointment"
            : "/api/user/book-appointment"),
        {
          companionId,
          slotDate,
          slotTime,
          slotEndTime,
          ...(rescheduleId ? { appointmentId: rescheduleId } : {}),
        },
        { headers: { token } },
      );

      if (data.success) {
        toast.success(data.message);
        getCompanionsData();
        navigate("/my-appointments");
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    companionInfo && (
      <div>
        {/* .......Companion Details...... */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div>
            <img
              className="bg-primary w-full sm:max-w-72 rounded-lg"
              src={companionInfo.image}
              alt={companionInfo.name}
            />
          </div>
          <div className="flex-1 border border-gray-400 rounded-lg p-8 py-7 bg-white mx-2 sm:mx-0 mt-[-80px] sm:mt-0">
            {/* Display companion details */}
            <p className="flex items-center gap-2 text-2xl font-medium text-gray-900">
              {companionInfo.name}{" "}
              <img
                className="w-5"
                src={assets.verified_icon}
                alt={companionInfo.name}
              />
            </p>
            <div className="flex items-center gap-2 text mt-1 text-gray-600">
              <p>{companionInfo.location}</p>
              <button className="py-0.5 px-2 border text-xs rounded-full">
                {companionInfo.experience} years of experience
              </button>
            </div>
            <div>
              <p className="flex items-center gap-1 text-sm font-medium text-gray-900 mt-3">
                About <img src={assets.info_icon} alt="Info" />
              </p>
              <p className="text-sm text-gray-500 max-w-[700px] mt-1">
                {companionInfo.about}
              </p>
            </div>
            <p className="text-gray-500 font-medium mt-4">
              Charge per hour:{" "}
              <span className="text-gray-600">{currencySymbol}</span>
              <span>{companionInfo.fees}</span>
            </p>
          </div>
        </div>
        {/* ....Booking slots ....*/}
        <div className="sm:ml-72 sm:pl-4 mt-4 font-medium text-gray-700">
          <p>{rescheduleId ? "Change appointment" : "Booking slots"}</p>
          <div className="flex gap-3 items-center w-full overflow-x-scroll mt-4">
            {companionSlots.map((item, index) => (
                <div
                  onClick={() => {
                    setSlotIndex(index);
                    setSlotTime("");
                    setSlotEndTime("");
                  }}
                  className={`text-center py-6 min-w-16 rounded-full cursor-pointer ${slotIndex === index ? "bg-primary text-white" : "border border-gray-200"}`}
                  key={index}
                >
                  <p>{daysOfWeek[item.date.getDay()]}</p>
                  <p>{item.date.getDate()}</p>
                </div>
              ))}
          </div>
          {selectedDay ? (
            <>
              <p className="mt-4 text-sm">Start time</p>
              <div className="flex items-center gap-3 w-full overflow-x-scroll mt-2">
                {selectedDay.slots.map((item) => (
                  <button
                    type="button"
                    onClick={() => {
                      setSlotTime(item.time);
                      setSlotEndTime("");
                    }}
                    className={`text-sm font-light flex-shrink-0 px-5 py-2 rounded-full cursor-pointer ${item.time === slotTime ? "bg-primary text-white" : "text-gray-400 border border-gray-300"}`}
                    key={item.time}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {slotTime && (
                <>
                  <p className="mt-4 text-sm">End time (minimum 2 hours)</p>
                  <div className="flex items-center gap-3 w-full overflow-x-scroll mt-2">
                    {endTimes.map((minutes) => {
                      const time = formatSlotTime(minutes);
                      return (
                        <button
                          type="button"
                          onClick={() => setSlotEndTime(time)}
                          className={`text-sm font-light flex-shrink-0 px-5 py-2 rounded-full cursor-pointer ${time === slotEndTime ? "bg-primary text-white" : "text-gray-400 border border-gray-300"}`}
                          key={time}
                        >
                          {formatTimeLabel(minutes)}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {isBookingRangeValid &&
                selectedStartMinutes !== null &&
                selectedEndMinutes !== null && (
                  <p className="mt-4 text-sm">
                    Duration: {(selectedEndMinutes - selectedStartMinutes) / 60}{" "}
                    hours | Total: {currencySymbol}
                    {(companionInfo.fees *
                      ((selectedEndMinutes - selectedStartMinutes) / 60)).toFixed(2)}
                  </p>
                )}
            </>
          ) : (
            <p className="mt-4 text-sm text-gray-500">
              No available two-hour bookings in the next 7 days.
            </p>
          )}
          <button
            onClick={bookAppointment}
            disabled={!isBookingRangeValid}
            className="bg-primary text-white text-sm font-light px-14 py-3 rounded-full my-6 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {rescheduleId ? "Save Changes" : "Book an appointment"}
          </button>
        </div>
        {/* .... Listing Related Companions ...*/}
        <RelatedCompanions
          companionId={companionId}
          location={companionInfo.location}
        />
      </div>
    )
  );
};

export default Appointment;
