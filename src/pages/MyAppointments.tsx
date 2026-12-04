import { useContext, useEffect, useState } from "react";
import { AppContext } from "../context/AppContext";
import { toast } from "react-toastify";
import axios from "axios";
import type { Companion } from "../types";

type Appointment = {
  _id: string;
  companionData: Companion;
  slotDate: string;
  slotTime: string;
};

const MyAppointments = () => {
  const { backendUrl, token } = useContext(AppContext);

  const [appointments, setAppointments] = useState<Appointment[]>([]);

  useEffect(() => {
    if (!token) return;

    axios
      .get(backendUrl + "/api/user/appointments", { headers: { token } })
      .then(({ data }) => {
        if (data.success) {
          console.log(data.appointments);
          setAppointments([...data.appointments].reverse());
        } else {
          toast.error(data.message);
        }
      })
      .catch((error) => {
        toast.error(error.message);
      });
  }, [backendUrl, token]);

  return (
    <div>
      <p className="pb-3 mt-12 font-medium text-zinc-700 border-b">
        My Appointments
      </p>
      <div>
        {appointments.map((item) => (
          <div
            className="grid grid-cols-[1fr_2fr] gap-4 sm:flex sm:gap-6 py-2 border-b"
            key={item._id}
          >
            <div>
              <img
                className="w-32 bg-indigo-50"
                src={item.companionData.image}
                alt={item.companionData.name}
              />
            </div>
            <div className="flex-1 text-sm text-zinc-600">
              <p className="text-neutral-800 font-semibold">
                {item.companionData.name}
              </p>
              <p>{item.companionData.location}</p>
              <p className="text-zinc-700 font-medium mt-1">Address: </p>
              <p className="text-xs">{item.companionData.address.line1}</p>
              <p className="text-xs">{item.companionData.address.line2}</p>
              <p className="text-xs mt-1">
                <span className="text-sm text-neutral-700 font-medium">
                  Date & Time:{" "}
                </span>{" "}
                {item.slotDate} | {item.slotTime}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default MyAppointments;
