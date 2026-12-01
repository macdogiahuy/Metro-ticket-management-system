import { Alert, Button, Form, InputNumber, Select, Space } from "antd";
import {
  DownOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  UpOutlined,
} from "@ant-design/icons";
import { QueryError, useReferences, WriteDialog } from "./components";
import type { Entity, Stop } from "./types";

export default function LineStopsEditor({
  line,
  direction,
  onClose,
}: {
  line: Entity;
  direction: number;
  onClose: () => void;
}) {
  const refs = useReferences(["stations"]);
  const initial = (line.stops ?? [])
    .filter((s) => s.direction === direction)
    .sort((a, b) => a.sequenceNo - b.sequenceNo);
  return (
    <WriteDialog
      title={`Cấu hình ga · ${direction === 0 ? "Chiều đi" : "Chiều về"}`}
      drawer
      method="put"
      path={`lines/${line.id}/stations`}
      fields={[]}
      initial={{ stops: initial }}
      onClose={onClose}
      description={
        <>
          <Alert
            type="info"
            showIcon
            title="Thứ tự được đánh số liên tục từ 1. Khoảng cách tính từ đầu tuyến phải tăng dần."
            description="Thời gian chạy tính bằng giây, dùng để tạo lịch dừng của chuyến."
          />
          {refs.error && <QueryError error={refs.error} retry={refs.retry} />}
        </>
      }
      validate={(_, raw) => {
        if (refs.error || refs.loading)
          return "Vui lòng tải danh sách ga trước khi lưu.";
        const stops = (raw.stops ?? []) as Stop[];
        if (!stops.length) return "Cần ít nhất một ga trên tuyến.";
        if (new Set(stops.map((s) => s.stationId)).size !== stops.length)
          return "Mỗi ga chỉ xuất hiện một lần trên cùng chiều.";
        if (
          stops.some(
            (s, i) =>
              i > 0 && s.distanceFromOriginM < stops[i - 1].distanceFromOriginM,
          )
        )
          return "Khoảng cách từ đầu tuyến phải tăng dần theo thứ tự ga.";
        return null;
      }}
      transform={(values, raw) => ({
        ...values,
        direction,
        stops: ((raw.stops ?? []) as Stop[]).map((s, i) => ({
          stationId: s.stationId,
          sequenceNo: i + 1,
          distanceFromOriginM: s.distanceFromOriginM,
          travelTimeSeconds: s.travelTimeSeconds,
        })),
      })}
    >
      <Form.List name="stops">
        {(fields, { add, remove, move }) => (
          <div className="stop-editor">
            {fields.map((field, index) => (
              <div className="stop-editor-row" key={field.key}>
                <div className="stop-number">{index + 1}</div>
                <div className="stop-fields">
                  <Form.Item
                    name={[field.name, "stationId"]}
                    label="Nhà ga"
                    rules={[{ required: true, message: "Vui lòng chọn ga." }]}
                  >
                    <Select
                      showSearch
                      optionFilterProp="label"
                      loading={refs.loading}
                      options={refs.data.stations?.map((s) => ({
                        value: s.id,
                        label: `${s.code} · ${s.name}`,
                      }))}
                    />
                  </Form.Item>
                  <div className="two-fields">
                    <Form.Item
                      name={[field.name, "distanceFromOriginM"]}
                      label="Từ đầu tuyến (m)"
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={0} precision={0} />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, "travelTimeSeconds"]}
                      label="Thời gian chạy (giây)"
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={0} precision={0} />
                    </Form.Item>
                  </div>
                </div>
                <Space orientation="vertical">
                  <Button
                    aria-label={`Đưa ga ${index + 1} lên`}
                    icon={<UpOutlined />}
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                  />
                  <Button
                    aria-label={`Đưa ga ${index + 1} xuống`}
                    icon={<DownOutlined />}
                    disabled={index === fields.length - 1}
                    onClick={() => move(index, index + 1)}
                  />
                  <Button
                    aria-label={`Bỏ ga ${index + 1}`}
                    danger
                    icon={<MinusCircleOutlined />}
                    onClick={() => remove(field.name)}
                  />
                </Space>
              </div>
            ))}
            <Button
              block
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() =>
                add({ distanceFromOriginM: 0, travelTimeSeconds: 0 })
              }
            >
              Thêm ga vào tuyến
            </Button>
          </div>
        )}
      </Form.List>
    </WriteDialog>
  );
}
